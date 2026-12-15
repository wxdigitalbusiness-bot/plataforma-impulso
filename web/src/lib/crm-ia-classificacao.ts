import { db } from "@/lib/db";
import { classificarComClaude } from "@/lib/claude";

const TAMANHO_LOTE = 10;

type MensagemRow = { de: string; conteudo: string | null; tipo: string };
type LeadParaClassificar = { lead_id: string; lead_nome: string; fase: string };

async function buscarEtapas(clienteId: number) {
  const rows = await db.clienteCrmWebhook.findMany({
    where: { clienteId },
    select: { etapaLabel: true },
    distinct: ["etapaLabel"],
  });
  return rows.map((r) => r.etapaLabel);
}

/** Fase que representa "lead novo, ainda sem triagem humana" — é o que o dono chama de "não classificado". */
async function buscarLabelNovoLead(clienteId: number): Promise<string> {
  const row = await db.clienteCrmWebhook.findFirst({ where: { clienteId, etapa: "novo_lead" }, select: { etapaLabel: true } });
  return row?.etapaLabel ?? "Novo Lead";
}

async function buscarLeadsElegiveis(clienteId: number, clientKey: string, faseNovoLead: string): Promise<LeadParaClassificar[]> {
  return db.$queryRaw<LeadParaClassificar[]>`
    SELECT fl.lead_id, fl.lead_nome, fl.fase
    FROM fb_leads fl
    WHERE lower(fl.client_key) = lower(${clientKey})
      AND fl.fase = ${faseNovoLead}
      AND NOT EXISTS (
        SELECT 1 FROM crm_lead_ia_sugestoes s WHERE s.cliente_id = ${clienteId} AND s.lead_id = fl.lead_id
      )
    ORDER BY fl.created_at ASC
    LIMIT ${TAMANHO_LOTE}
  `;
}

async function buscarConversa(clientKey: string, leadId: string): Promise<string> {
  const msgs = await db.$queryRaw<MensagemRow[]>`
    SELECT de, conteudo, tipo FROM crm_mensagens
    WHERE lower(client_key) = lower(${clientKey}) AND lead_id = ${leadId}
    ORDER BY recebida_em ASC
  `;
  if (msgs.length === 0) return "(sem mensagens registradas)";
  return msgs
    .map((m) => `${m.de}: ${m.conteudo ?? `[${m.tipo}]`}`)
    .join("\n");
}

type SugestaoIA = { fase_sugerida: string; resumo: string; motivo: string };

async function classificarLead(conversa: string, leadNome: string, etapasValidas: string[]): Promise<SugestaoIA> {
  return classificarComClaude<SugestaoIA>({
    system:
      "Você classifica leads de WhatsApp de uma empresa de festas de pizza, com base no histórico da conversa. " +
      "Responda sempre em português do Brasil, de forma objetiva.",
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
  });
}

export async function rodarLoteClassificacaoIA(clienteId: number): Promise<{ processados: number }> {
  const cliente = await db.cliente.findUnique({ where: { id: clienteId }, select: { n8nClientKey: true } });
  if (!cliente?.n8nClientKey) throw new Error("Cliente sem CRM configurado.");

  const etapasValidas = await buscarEtapas(clienteId);
  const faseNovoLead = await buscarLabelNovoLead(clienteId);
  const leads = await buscarLeadsElegiveis(clienteId, cliente.n8nClientKey, faseNovoLead);

  for (const lead of leads) {
    const conversa = await buscarConversa(cliente.n8nClientKey, lead.lead_id);
    const sugestao = await classificarLead(conversa, lead.lead_nome, etapasValidas);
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
  }

  return { processados: leads.length };
}
