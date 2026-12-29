import { db } from "@/lib/db";
import { classificarComClaude } from "@/lib/claude";
import { transcreverAudiosDoLead } from "@/lib/transcricao-audio";
import { moverFaseLead } from "@/lib/crm-lead-fase";

const TAMANHO_LOTE = 20;
const SIMULTANEOS = 4;

type MensagemRow = { de: string; conteudo: string | null; tipo: string; transcricao: string | null };
type LeadParaClassificar = { lead_id: string; lead_nome: string; fase: string };

type EtapaInfo = { etapa: string; etapaLabel: string; descricao: string | null; tipoConversao: string | null };

async function buscarEtapas(clienteId: number): Promise<EtapaInfo[]> {
  return db.clienteCrmWebhook.findMany({
    where: { clienteId },
    select: { etapa: true, etapaLabel: true, descricao: true, tipoConversao: true },
    distinct: ["etapaLabel"],
  });
}

/** Fase que representa "lead novo, ainda sem triagem humana" — é o que o dono chama de "não classificado". */
export async function buscarLabelNovoLead(clienteId: number): Promise<string> {
  const row = await db.clienteCrmWebhook.findFirst({ where: { clienteId, etapa: "novo_lead" }, select: { etapaLabel: true } });
  return row?.etapaLabel ?? "Novo Lead";
}

// Quantas sugestões de outras etapas podem ficar esperando revisão antes de
// pararmos de puxar leads antigos da triagem (o dono revisa de 100 em 100).
const MAX_PENDENTES_REVISAO = 100;

// Em "Novo Lead", elegível = nunca classificado; OU a última sugestão foi marcada
// "errou"; OU a IA deixou em "Novo Lead" e chegou mensagem depois.
//
// Nas outras etapas (menos as de conversão "concluido", que contariam a venda em
// dobro na Meta), elegível = a última sugestão foi marcada "errou" e ninguém mexeu
// no lead; OU o lead escreveu / a equipe mandou valores (R$) desde a última
// avaliação ou entrada na etapa. Quem já espera revisão não volta pra fila.
async function buscarLeadsElegiveis(
  clienteId: number,
  clientKey: string,
  faseNovoLead: string,
  fasesConcluidas: string[]
): Promise<LeadParaClassificar[]> {
  return db.$queryRaw<LeadParaClassificar[]>`
    SELECT fl.lead_id, fl.lead_nome, fl.fase
    FROM fb_leads fl
    LEFT JOIN LATERAL (
      SELECT s.revisado, s.correto, s.fase_atual, s.fase_sugerida, s.criado_em FROM crm_lead_ia_sugestoes s
      WHERE s.cliente_id = ${clienteId} AND s.lead_id = fl.lead_id
      ORDER BY s.criado_em DESC
      LIMIT 1
    ) ultima ON true
    LEFT JOIN LATERAL (
      SELECT max(h.entrou_em) AS entrou_em FROM crm_historico_etapas h
      WHERE h.lead_id = fl.lead_id AND lower(h.client_key) = lower(${clientKey})
    ) etapa ON true
    WHERE lower(fl.client_key) = lower(${clientKey})
      AND (
        (
          fl.fase = ${faseNovoLead}
          AND (
            ultima.revisado IS NULL
            OR (ultima.revisado = true AND ultima.correto = false)
            OR (
              lower(ultima.fase_sugerida) = lower(${faseNovoLead})
              AND EXISTS (
                SELECT 1 FROM crm_mensagens m
                WHERE lower(m.client_key) = lower(${clientKey})
                  AND m.lead_id = fl.lead_id
                  AND m.criado_em > ultima.criado_em
              )
            )
          )
        )
        OR (
          fl.fase <> ${faseNovoLead}
          AND fl.fase <> ALL(${fasesConcluidas}::text[])
          AND ultima.revisado IS DISTINCT FROM false
          AND (
            (ultima.correto = false AND ultima.fase_atual = fl.fase)
            OR EXISTS (
              SELECT 1 FROM crm_mensagens m
              WHERE lower(m.client_key) = lower(${clientKey})
                AND m.lead_id = fl.lead_id
                AND (m.de = 'lead' OR m.conteudo LIKE '%R$%')
                AND m.criado_em > CASE
                  WHEN lower(ultima.fase_sugerida) = lower(fl.fase) THEN ultima.criado_em
                  ELSE greatest(ultima.criado_em, etapa.entrou_em)
                END
            )
          )
        )
      )
    ORDER BY (fl.fase = ${faseNovoLead}) DESC, fl.created_at ASC
    LIMIT ${TAMANHO_LOTE}
  `;
}

/** Leads parados na triagem que a IA nunca avaliou, do mais recente pro mais antigo. */
async function buscarTriagemNuncaAvaliada(
  clienteId: number,
  clientKey: string,
  faseTriagem: string,
  jaNoLote: string[],
  limite: number
): Promise<LeadParaClassificar[]> {
  return db.$queryRaw<LeadParaClassificar[]>`
    SELECT fl.lead_id, fl.lead_nome, fl.fase
    FROM fb_leads fl
    WHERE lower(fl.client_key) = lower(${clientKey})
      AND fl.fase = ${faseTriagem}
      AND fl.lead_id <> ALL(${jaNoLote}::text[])
      AND NOT EXISTS (
        SELECT 1 FROM crm_lead_ia_sugestoes s WHERE s.cliente_id = ${clienteId} AND s.lead_id = fl.lead_id
      )
    ORDER BY fl.created_at DESC
    LIMIT ${limite}
  `;
}

async function montarLote(clienteId: number, clientKey: string, etapas: EtapaInfo[], faseNovoLead: string): Promise<LeadParaClassificar[]> {
  const fasesConcluidas = etapas.filter((e) => e.tipoConversao === "concluido").map((e) => e.etapaLabel);
  const leads = await buscarLeadsElegiveis(clienteId, clientKey, faseNovoLead, fasesConcluidas);

  const faseTriagem = etapas.find((e) => e.etapa === "triagem")?.etapaLabel;
  if (!faseTriagem || leads.length >= TAMANHO_LOTE) return leads;

  const pendentes = await db.crmLeadIaSugestao.count({
    where: { clienteId, revisado: false, faseAtual: { not: faseNovoLead } },
  });
  const vagas = MAX_PENDENTES_REVISAO - pendentes - leads.filter((l) => l.fase !== faseNovoLead).length;
  const limite = Math.min(TAMANHO_LOTE - leads.length, vagas);
  if (limite <= 0) return leads;
  const antigos = await buscarTriagemNuncaAvaliada(clienteId, clientKey, faseTriagem, leads.map((l) => l.lead_id), limite);
  return [...leads, ...antigos];
}

async function buscarConversa(clientKey: string, leadId: string): Promise<string> {
  const msgs = await db.$queryRaw<MensagemRow[]>`
    SELECT de, conteudo, tipo, transcricao FROM crm_mensagens
    WHERE lower(client_key) = lower(${clientKey}) AND lead_id = ${leadId}
    ORDER BY recebida_em ASC
  `;
  if (msgs.length === 0) return "(sem mensagens registradas)";
  return msgs
    .map((m) => {
      const texto = m.conteudo ?? (m.tipo === "audio" ? m.transcricao : null);
      return `${m.de}: ${texto ?? `[${m.tipo}]`}`;
    })
    .join("\n");
}

type Correcao = { leadId: string; faseSugerida: string; resumo: string; anotacao: string | null };

// ponytail: só as 40 correções mais recentes entram no prompt; se passar disso, consolidar as antigas no glossário das etapas.
const MAX_CORRECOES = 40;

/** Sugestões que o dono marcou como erradas em /ia-teste, com a explicação dele. */
async function buscarCorrecoes(clienteId: number): Promise<Correcao[]> {
  return db.crmLeadIaSugestao.findMany({
    where: { clienteId, revisado: true, correto: false },
    select: { leadId: true, faseSugerida: true, resumo: true, anotacao: true },
    orderBy: { criadoEm: "desc" },
    take: MAX_CORRECOES,
  });
}

type SugestaoIA = { fase_sugerida: string; resumo: string; motivo: string };

// Às vezes o modelo, mesmo com tool_choice forçado, devolve o tool_use sem todos os campos
// "required" do schema — não é erro de rede nem de token, é inconsistência do próprio modelo.
// Tenta de novo antes de desistir.
async function classificarLead(
  conversa: string,
  lead: LeadParaClassificar,
  faseNovoLead: string,
  etapas: EtapaInfo[],
  correcoes: Correcao[]
): Promise<SugestaoIA> {
  const etapasValidas = etapas.map((e) => e.etapaLabel);
  const glossario = etapas
    .filter((e) => e.descricao)
    .map((e) => `- ${e.etapaLabel}: ${e.descricao}`)
    .join("\n");

  const regrasDoDono = correcoes
    .filter((c) => c.anotacao && c.leadId !== lead.lead_id)
    .map((c) => `- Caso: ${c.resumo}\n  A IA disse "${c.faseSugerida}" e errou. Correção do dono: ${c.anotacao}`)
    .join("\n");
  const errosDesteLead = correcoes
    .filter((c) => c.leadId === lead.lead_id)
    .map((c) => `- "${c.faseSugerida}" foi marcada como ERRADA.${c.anotacao ? ` Explicação do dono: ${c.anotacao}` : ""}`)
    .join("\n");

  const opts = {
    system:
      "Você classifica leads de WhatsApp de uma empresa de festas de pizza, com base no histórico da conversa. " +
      "Use estritamente o significado de cada etapa do funil definido pelo dono do negócio:\n\n" +
      glossario +
      (regrasDoDono
        ? "\n\nCORREÇÕES DO DONO em outros leads. Aplique o mesmo raciocínio só quando o caso for realmente " +
          "parecido; nesses casos elas têm prioridade sobre o glossário acima:\n" + regrasDoDono
        : "") +
      "\n\nIMPORTANTE: mensagens de divulgação genérica (campanhas promocionais tipo Black Friday/Black November, " +
      "promoções de data comemorativa, textos automáticos de indisponibilidade) NÃO contam como orçamento enviado, " +
      "mesmo que mencionem preços ou condições gerais. Só é orçamento enviado quando a equipe manda valores ou uma " +
      "proposta específica para a necessidade deste lead (data, quantidade de convidados, tipo de serviço).\n\n" +
      "Responda sempre em português do Brasil, de forma objetiva. Preencha cada campo do formulário apenas com " +
      "texto simples: nunca use tags XML, markdown de parâmetro (ex: <parameter>) ou qualquer sintaxe de " +
      "function-calling dentro do valor de um campo.",
    prompt:
      `Lead: ${lead.lead_nome}\n\n` +
      (lead.fase !== faseNovoLead
        ? `Etapa atual no CRM: ${lead.fase}. Reavalie pela conversa inteira, com atenção às mensagens mais recentes. ` +
          `Se nada justificar mudança, escolha a mesma etapa.\n\n`
        : "") +
      `Conversa:\n${conversa}\n\n` +
      (errosDesteLead
        ? `Este mesmo lead já foi classificado antes e o dono corrigiu:\n${errosDesteLead}\n` +
          `Siga a explicação do dono e não repita a etapa errada, a menos que mensagens novas mudem o quadro.\n\n`
        : "") +
      `Escolha a fase mais adequada para esse lead dentre as etapas reais do CRM deste cliente, ` +
      `e explique o resumo da conversa e o motivo da escolha.`,
    toolName: "classificar_lead",
    toolDescription: "Classifica um lead de CRM em uma das etapas existentes, com resumo e motivo.",
    inputSchema: {
      type: "object",
      properties: {
        fase_sugerida: { type: "string", enum: etapasValidas, description: "Etapa do CRM mais adequada para este lead." },
        resumo: { type: "string", description: "Resumo em 1 frase curta do que o lead quer/perguntou." },
        motivo: { type: "string", description: "Por que essa fase foi escolhida, em 1 frase." },
      },
      required: ["fase_sugerida", "resumo", "motivo"],
    },
  };

  const MAX_TENTATIVAS = 3;
  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
    const sugestao = await classificarComClaude<SugestaoIA>(opts);
    if (sugestao.fase_sugerida && sugestao.resumo && sugestao.motivo) return sugestao;
  }
  throw new Error(`Claude não devolveu fase_sugerida/resumo/motivo completos para o lead "${lead.lead_nome}" após ${MAX_TENTATIVAS} tentativas.`);
}

export async function rodarLoteClassificacaoIA(clienteId: number): Promise<{ processados: number }> {
  const cliente = await db.cliente.findUnique({ where: { id: clienteId }, select: { n8nClientKey: true, evolutionInstance: true } });
  if (!cliente?.n8nClientKey) throw new Error("Cliente sem CRM configurado.");

  const etapas = await buscarEtapas(clienteId);
  const faseNovoLead = await buscarLabelNovoLead(clienteId);
  const leads = await montarLote(clienteId, cliente.n8nClientKey, etapas, faseNovoLead);
  const correcoes = await buscarCorrecoes(clienteId);

  const clientKey = cliente.n8nClientKey;
  const evolutionInstance = cliente.evolutionInstance;

  async function processar(lead: LeadParaClassificar): Promise<boolean> {
    try {
      if (evolutionInstance) {
        // Falha ao transcrever não impede a classificação — ela só cai de volta pro "[audio]".
        await transcreverAudiosDoLead(clientKey, lead.lead_id, evolutionInstance).catch((e) =>
          console.error(`Falha ao transcrever áudios do lead ${lead.lead_id}:`, e)
        );
      }
      const conversa = await buscarConversa(clientKey, lead.lead_id);
      const sugestao = await classificarLead(conversa, lead, faseNovoLead, etapas, correcoes);
      // A IA às vezes devolve a etapa com outra capitalização; grava a grafia do CRM.
      const etapaAlvo = etapas.find((e) => e.etapaLabel.toLowerCase() === sugestao.fase_sugerida.toLowerCase());
      await db.crmLeadIaSugestao.create({
        data: {
          clienteId,
          leadId: lead.lead_id,
          faseAtual: lead.fase,
          faseSugerida: etapaAlvo?.etapaLabel ?? sugestao.fase_sugerida,
          resumo: sugestao.resumo,
          motivo: sugestao.motivo,
        },
      });

      // Só quem está em "Novo Lead" é movido direto. "Negócio concluído" (dispara
      // conversão pro Meta CAPI) e os leads das outras etapas esperam o "acertou"
      // no /ia-teste; o automático das outras etapas só liga depois dessa revisão.
      if (lead.fase === faseNovoLead && etapaAlvo && etapaAlvo.tipoConversao !== "concluido") {
        await moverFaseLead(clienteId, lead.lead_id, etapaAlvo.etapa, etapaAlvo.etapaLabel);
      }
      return true;
    } catch (e) {
      // Um lead com falha (ex: Claude devolveu resposta incompleta) não derruba o lote inteiro —
      // ele continua sem sugestão e é pego de novo na próxima vez que o lote rodar.
      console.error(`Falha ao classificar lead ${lead.lead_id}:`, e);
      return false;
    }
  }

  // Alguns por vez: 100+ leads em sequência passariam do limite de 5 min da chamada do n8n.
  let processados = 0;
  for (let i = 0; i < leads.length; i += SIMULTANEOS) {
    const feitos = await Promise.all(leads.slice(i, i + SIMULTANEOS).map(processar));
    processados += feitos.filter(Boolean).length;
  }

  return { processados };
}

const DIAS_SEM_RESPOSTA = 90;

// Só entra quem a IA avaliou como triagem E o dono confirmou ("acertou"). Se alguém
// tirar o lead de Perdido na mão, a regra não o manda de volta: precisa de nova avaliação.
async function buscarTriagemSemResposta(clienteId: number, clientKey: string, faseTriagem: string, fasePerdido: string, dias: number) {
  return db.$queryRaw<{ lead_id: string }[]>`
    SELECT fl.lead_id
    FROM fb_leads fl
    JOIN LATERAL (
      SELECT s.revisado, s.correto, s.fase_sugerida, s.criado_em FROM crm_lead_ia_sugestoes s
      WHERE s.cliente_id = ${clienteId} AND s.lead_id = fl.lead_id
      ORDER BY s.criado_em DESC
      LIMIT 1
    ) ultima ON ultima.revisado = true AND ultima.correto = true AND lower(ultima.fase_sugerida) = lower(${faseTriagem})
    WHERE lower(fl.client_key) = lower(${clientKey})
      AND fl.fase = ${faseTriagem}
      AND coalesce(
        (SELECT max(m.recebida_em) FROM crm_mensagens m
          WHERE lower(m.client_key) = lower(${clientKey}) AND m.lead_id = fl.lead_id AND m.de = 'lead'),
        fl.created_at
      ) < now() - make_interval(days => ${dias}::int)
      AND NOT EXISTS (
        SELECT 1 FROM crm_historico_etapas h
        WHERE h.lead_id = fl.lead_id AND lower(h.client_key) = lower(${clientKey})
          AND h.etapa = ${fasePerdido} AND h.entrou_em > ultima.criado_em
      )
  `;
}

/** Triagem já revisada em que o lead não escreve há 90 dias vira Perdido, com o motivo "Não respondeu". */
export async function perderTriagemSemResposta(clienteId: number): Promise<number> {
  const cliente = await db.cliente.findUnique({ where: { id: clienteId }, select: { n8nClientKey: true } });
  const etapas = await buscarEtapas(clienteId);
  const triagem = etapas.find((e) => e.etapa === "triagem");
  const perdido = etapas.find((e) => e.etapa === "perdido");
  if (!cliente?.n8nClientKey || !triagem || !perdido) return 0;

  const leads = await buscarTriagemSemResposta(clienteId, cliente.n8nClientKey, triagem.etapaLabel, perdido.etapaLabel, DIAS_SEM_RESPOSTA);
  let movidos = 0;
  for (const { lead_id } of leads) {
    const r = await moverFaseLead(clienteId, lead_id, perdido.etapa, perdido.etapaLabel, "Não respondeu");
    if (r.ok) movidos++;
  }
  return movidos;
}
