import { db } from "@/lib/db";
import { classificarComClaude } from "@/lib/claude";
import { baixarMidiaBase64, DIAS_MIDIA_DISPONIVEL } from "@/lib/transcricao-audio";
import { buscarConversa } from "@/lib/crm-conversa";

const SIMULTANEOS = 6;

// A leitura fica em crm_mensagens.transcricao, então a IA também a vê na conversa.
// buscarPagamentos lê o valor de volta deste mesmo prefixo.
const PREFIXO_PAGO = "Comprovante de pagamento: R$ ";
const NAO_E_COMPROVANTE = "(arquivo que não é comprovante de pagamento)";

type Leitura = { tipo: "comprovante_pago" | "comprovante_agendado" | "outro"; valor: number | null };

async function lerArquivo(base64: string, mimetype: string): Promise<string | null> {
  const pdf = mimetype.includes("pdf");
  const imagem = /image\/(jpeg|png|webp|gif)/.exec(mimetype)?.[0];
  if (!pdf && !imagem) return NAO_E_COMPROVANTE;

  const leitura = await classificarComClaude<Leitura>({
    system: "Você lê arquivos que clientes enviam pelo WhatsApp a uma empresa de festas.",
    prompt: [
      pdf
        ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } }
        : { type: "image", source: { type: "base64", media_type: imagem, data: base64 } },
      {
        type: "text",
        text: "Este arquivo é um comprovante de pagamento já efetuado (Pix, transferência, cartão)? Agendamento não conta como efetuado.",
      },
    ],
    toolName: "registrar",
    toolDescription: "Registra a leitura do arquivo.",
    inputSchema: {
      type: "object",
      properties: {
        tipo: { type: "string", enum: ["comprovante_pago", "comprovante_agendado", "outro"] },
        valor: { type: ["number", "null"], description: "Valor pago, em reais." },
      },
      required: ["tipo", "valor"],
    },
  });
  if (leitura.tipo === "outro") return NAO_E_COMPROVANTE;
  if (!(typeof leitura.valor === "number" && leitura.valor > 0)) return "Comprovante com valor ilegível";
  return leitura.tipo === "comprovante_pago"
    ? `${PREFIXO_PAGO}${leitura.valor.toFixed(2)}`
    : `Comprovante de AGENDAMENTO, ainda não pago: R$ ${leitura.valor.toFixed(2)}`;
}

/**
 * Lê as fotos e PDFs que os leads mandaram e ainda não foram lidos. Roda toda noite para todas
 * as etapas (inclusive concluídos, que mandam a 2ª parcela), porque o WhatsApp apaga o arquivo
 * em poucas semanas. O que não baixar fica sem leitura e é tentado de novo na noite seguinte.
 */
export async function lerComprovantesNovos(clienteId: number): Promise<number> {
  const cliente = await db.cliente.findUnique({ where: { id: clienteId }, select: { n8nClientKey: true, evolutionInstance: true } });
  if (!cliente?.n8nClientKey || !cliente.evolutionInstance) return 0;
  const instancia = cliente.evolutionInstance;

  const msgs = await db.$queryRaw<{ id: bigint; lead_id: string; evolution_msg_id: string | null; de: string }[]>`
    SELECT m.id, m.lead_id, m.evolution_msg_id, m.de
    FROM crm_mensagens m
    JOIN fb_leads fl ON fl.lead_id = m.lead_id AND lower(fl.client_key) = lower(m.client_key)
    WHERE lower(m.client_key) = lower(${cliente.n8nClientKey})
      AND m.de = 'lead' AND m.tipo IN ('image', 'document') AND m.transcricao IS NULL
      AND m.recebida_em > now() - make_interval(days => ${DIAS_MIDIA_DISPONIVEL}::int)
      AND fl.eh_colaborador IS NOT TRUE
    ORDER BY m.recebida_em ASC
  `;

  let lidos = 0;
  for (let i = 0; i < msgs.length; i += SIMULTANEOS) {
    await Promise.all(
      msgs.slice(i, i + SIMULTANEOS).map(async (msg) => {
        try {
          const midia = await baixarMidiaBase64(instancia, msg.lead_id, msg);
          if (!midia) return;
          const texto = await lerArquivo(midia.base64, midia.mimetype);
          await db.$executeRaw`UPDATE crm_mensagens SET transcricao = ${texto} WHERE id = ${msg.id}`;
          lidos++;
        } catch (e) {
          console.error(`Falha ao ler arquivo (msg ${msg.id}, lead ${msg.lead_id}):`, e);
        }
      })
    );
  }
  return lidos;
}

export type ValorFechado = {
  jaLancado: number | null;
  pagamentos: { valor: number; data: string }[];
  sugestao: { valor: number | null; trecho: string | null } | null;
};

/** O que mostrar na revisão de um "Negócio concluído": valor sugerido, comprovantes lidos e o que já está no CRM. */
export async function buscarValorFechado(clientKey: string, leadId: string): Promise<ValorFechado> {
  const [lancado, comprovantes] = await Promise.all([
    db.$queryRaw<{ total: number | null }[]>`
      SELECT sum(valor)::float AS total FROM crm_historico_negociacao
      WHERE lead_id = ${leadId} AND lower(client_key) = lower(${clientKey})
    `,
    db.$queryRaw<{ transcricao: string; recebida_em: Date }[]>`
      SELECT transcricao, recebida_em FROM crm_mensagens
      WHERE lead_id = ${leadId} AND lower(client_key) = lower(${clientKey})
        AND tipo IN ('image', 'document') AND transcricao LIKE ${PREFIXO_PAGO + "%"}
      ORDER BY recebida_em ASC
    `,
  ]);
  const jaLancado = lancado[0]?.total ?? null;
  // Data da mensagem, não a do comprovante: a IA às vezes troca dia e mês.
  const pagamentos = comprovantes.map((c) => ({
    valor: Number(c.transcricao.slice(PREFIXO_PAGO.length)),
    data: c.recebida_em.toISOString(),
  }));

  // Falha da IA não impede a revisão: o dono digita o valor.
  const sugestao = jaLancado
    ? null
    : await sugerirValor(clientKey, leadId).catch((e) => {
        console.error(`Falha ao sugerir valor do lead ${leadId}:`, e);
        return null;
      });
  return { jaLancado, pagamentos, sugestao };
}

async function sugerirValor(clientKey: string, leadId: string): Promise<{ valor: number | null; trecho: string | null }> {
  const r = await classificarComClaude<{ valor_total: number | null; trecho: string | null }>({
    system:
      "Você lê conversas de WhatsApp de uma empresa de rodízio de pizza para festas e descobre o VALOR TOTAL fechado do contrato, em reais. " +
      "Regras: (1) queremos o total da festa, nunca só a entrada/sinal, o saldo restante ou o preço por pessoa; " +
      "(2) se houver vários orçamentos, vale o que o cliente escolheu; se o número de convidados ou o valor mudou depois, vale o último combinado; " +
      "(3) use os comprovantes para confirmar: normalmente o cliente paga 50% de entrada e o resto depois; " +
      "(4) não inclua taxa ou juros de cartão; (5) se houver mais de uma festa, use a mais recente que foi fechada; " +
      "(6) se a conversa não permitir saber com segurança, devolva null. Nunca chute.",
    prompt: `Conversa:\n${await buscarConversa(clientKey, leadId)}`,
    toolName: "registrar_valor",
    toolDescription: "Registra o valor total fechado.",
    inputSchema: {
      type: "object",
      properties: {
        raciocinio: { type: "string", description: "Conta feita, em 1 ou 2 frases, citando os números da conversa." },
        valor_total: { type: ["number", "null"] },
        trecho: { type: ["string", "null"], description: "Trecho curto, copiado da conversa, que mostra esse valor." },
      },
      required: ["raciocinio", "valor_total", "trecho"],
    },
  });
  return { valor: r.valor_total ?? null, trecho: r.trecho ?? null };
}

/** Grava o valor confirmado pelo dono. Se o lead já tem lançamento, não mexe: Resultados soma tudo e contaria em dobro. */
export async function lancarValorFechado(clientKey: string, leadId: string, valor: number): Promise<void> {
  await db.$transaction(async (tx) => {
    const inseridos = await tx.$executeRaw`
      INSERT INTO crm_historico_negociacao (lead_id, client_key, valor)
      SELECT ${leadId}, ${clientKey}, ${valor}::numeric
      WHERE NOT EXISTS (
        SELECT 1 FROM crm_historico_negociacao WHERE lead_id = ${leadId} AND lower(client_key) = lower(${clientKey})
      )
    `;
    if (inseridos === 0) return;
    await tx.$executeRaw`
      UPDATE fb_leads SET valor_negociacao = ${valor}::numeric
      WHERE lead_id = ${leadId} AND lower(client_key) = lower(${clientKey})
    `;
  });
}
