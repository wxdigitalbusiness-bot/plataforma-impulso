import { db } from "@/lib/db";
import { classificarComClaude } from "@/lib/claude";
import { transcreverAudiosDoLead } from "@/lib/transcricao-audio";
import { moverFaseLead } from "@/lib/crm-lead-fase";

const TAMANHO_LOTE = 20;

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
async function buscarLabelNovoLead(clienteId: number): Promise<string> {
  const row = await db.clienteCrmWebhook.findFirst({ where: { clienteId, etapa: "novo_lead" }, select: { etapaLabel: true } });
  return row?.etapaLabel ?? "Novo Lead";
}

// Elegível = nunca classificado, OU a última sugestão foi revisada e marcada
// "errou" (nesse caso reclassifica e cria uma nova sugestão, preservando o
// histórico das tentativas anteriores — não há mais unicidade por lead).
async function buscarLeadsElegiveis(clienteId: number, clientKey: string, faseNovoLead: string): Promise<LeadParaClassificar[]> {
  return db.$queryRaw<LeadParaClassificar[]>`
    SELECT fl.lead_id, fl.lead_nome, fl.fase
    FROM fb_leads fl
    LEFT JOIN LATERAL (
      SELECT s.revisado, s.correto FROM crm_lead_ia_sugestoes s
      WHERE s.cliente_id = ${clienteId} AND s.lead_id = fl.lead_id
      ORDER BY s.criado_em DESC
      LIMIT 1
    ) ultima ON true
    WHERE lower(fl.client_key) = lower(${clientKey})
      AND fl.fase = ${faseNovoLead}
      AND (ultima.revisado IS NULL OR (ultima.revisado = true AND ultima.correto = false))
    ORDER BY fl.created_at ASC
    LIMIT ${TAMANHO_LOTE}
  `;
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

type SugestaoIA = { fase_sugerida: string; resumo: string; motivo: string };

// Às vezes o modelo, mesmo com tool_choice forçado, devolve o tool_use sem todos os campos
// "required" do schema — não é erro de rede nem de token, é inconsistência do próprio modelo.
// Tenta de novo antes de desistir.
async function classificarLead(conversa: string, leadNome: string, etapas: EtapaInfo[]): Promise<SugestaoIA> {
  const etapasValidas = etapas.map((e) => e.etapaLabel);
  const glossario = etapas
    .filter((e) => e.descricao)
    .map((e) => `- ${e.etapaLabel}: ${e.descricao}`)
    .join("\n");

  const opts = {
    system:
      "Você classifica leads de WhatsApp de uma empresa de festas de pizza, com base no histórico da conversa. " +
      "Use estritamente o significado de cada etapa do funil definido pelo dono do negócio:\n\n" +
      glossario +
      "\n\nIMPORTANTE: mensagens de divulgação genérica (campanhas promocionais tipo Black Friday/Black November, " +
      "promoções de data comemorativa, textos automáticos de indisponibilidade) NÃO contam como orçamento enviado, " +
      "mesmo que mencionem preços ou condições gerais. Só é orçamento enviado quando a equipe manda valores ou uma " +
      "proposta específica para a necessidade deste lead (data, quantidade de convidados, tipo de serviço).\n\n" +
      "Responda sempre em português do Brasil, de forma objetiva. Preencha cada campo do formulário apenas com " +
      "texto simples: nunca use tags XML, markdown de parâmetro (ex: <parameter>) ou qualquer sintaxe de " +
      "function-calling dentro do valor de um campo.",
    prompt:
      `Lead: ${leadNome}\n\nConversa:\n${conversa}\n\n` +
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
  throw new Error(`Claude não devolveu fase_sugerida/resumo/motivo completos para o lead "${leadNome}" após ${MAX_TENTATIVAS} tentativas.`);
}

export async function rodarLoteClassificacaoIA(clienteId: number): Promise<{ processados: number }> {
  const cliente = await db.cliente.findUnique({ where: { id: clienteId }, select: { n8nClientKey: true, evolutionInstance: true } });
  if (!cliente?.n8nClientKey) throw new Error("Cliente sem CRM configurado.");

  const etapas = await buscarEtapas(clienteId);
  const faseNovoLead = await buscarLabelNovoLead(clienteId);
  const leads = await buscarLeadsElegiveis(clienteId, cliente.n8nClientKey, faseNovoLead);

  let processados = 0;
  for (const lead of leads) {
    try {
      if (cliente.evolutionInstance) {
        // Falha ao transcrever não impede a classificação — ela só cai de volta pro "[audio]".
        await transcreverAudiosDoLead(cliente.n8nClientKey, lead.lead_id, cliente.evolutionInstance).catch((e) =>
          console.error(`Falha ao transcrever áudios do lead ${lead.lead_id}:`, e)
        );
      }
      const conversa = await buscarConversa(cliente.n8nClientKey, lead.lead_id);
      const sugestao = await classificarLead(conversa, lead.lead_nome, etapas);
      await db.crmLeadIaSugestao.create({
        data: {
          clienteId,
          leadId: lead.lead_id,
          faseAtual: lead.fase,
          faseSugerida: sugestao.fase_sugerida,
          resumo: sugestao.resumo,
          motivo: sugestao.motivo,
        },
      });

      // Move direto, sem esperar revisão humana — exceto "Negócio concluído",
      // que dispara evento de conversão pro Meta CAPI e fica mais caro de
      // desfazer, então essa continua exigindo confirmação manual no /ia-teste.
      const etapaAlvo = etapas.find((e) => e.etapaLabel.toLowerCase() === sugestao.fase_sugerida.toLowerCase());
      if (etapaAlvo && etapaAlvo.tipoConversao !== "concluido") {
        await moverFaseLead(clienteId, lead.lead_id, etapaAlvo.etapa, etapaAlvo.etapaLabel);
      }

      processados++;
    } catch (e) {
      // Um lead com falha (ex: Claude devolveu resposta incompleta) não derruba o lote inteiro —
      // ele continua sem sugestão e é pego de novo na próxima vez que o lote rodar.
      console.error(`Falha ao classificar lead ${lead.lead_id}:`, e);
    }
  }

  return { processados };
}
