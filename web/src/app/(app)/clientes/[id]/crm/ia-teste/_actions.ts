"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { rodarLoteClassificacaoIA } from "@/lib/crm-ia-classificacao";
import { moverFaseLead } from "@/lib/crm-lead-fase";
import { lancarValorFechado } from "@/lib/comprovantes";
import { parseValorBR } from "@/lib/valor-br";

type Result = { ok: true; processados?: number } | { ok: false; erro: string };

export async function rodarLote(clienteId: number): Promise<Result> {
  try {
    const { processados } = await rodarLoteClassificacaoIA(clienteId);
    revalidatePath(`/clientes/${clienteId}/crm/ia-teste`);
    return { ok: true, processados };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

export async function marcarSugestao(id: number, clienteId: number, correto: boolean, anotacao: string, valorTexto = ""): Promise<void> {
  const valor = valorTexto.trim() ? parseValorBR(valorTexto) : null;
  if (valorTexto.trim() && valor === null) throw new Error("Valor inválido.");

  const sugestao = await db.crmLeadIaSugestao.update({
    where: { id },
    data: { revisado: true, correto, anotacao: anotacao || null },
  });

  // Busca case-insensitive: a IA às vezes devolve a etapa com capitalização
  // diferente da cadastrada (ex: "Triagem" vs "triagem" no banco), e usar o
  // label exato do banco (não o da IA) garante que fb_leads.fase sempre
  // recebe a grafia canônica.
  const etapaSugerida = await db.clienteCrmWebhook.findFirst({
    where: { clienteId, etapaLabel: { equals: sugestao.faseSugerida, mode: "insensitive" } },
    select: { etapa: true, etapaLabel: true, tipoConversao: true },
  });
  const leadAtual = await db.$queryRaw<{ fase: string; client_key: string }[]>`
    SELECT fl.fase, fl.client_key FROM fb_leads fl
    JOIN clientes c ON lower(c.n8n_client_key) = lower(fl.client_key)
    WHERE c.id = ${clienteId} AND fl.lead_id = ${sugestao.leadId}
    LIMIT 1
  `;

  const faseHoje = leadAtual[0]?.fase;

  if (correto) {
    if (valor !== null && leadAtual[0] && etapaSugerida?.tipoConversao === "concluido") {
      await lancarValorFechado(leadAtual[0].client_key, sugestao.leadId, valor);
    }
    // Leads que estavam em "Novo Lead" já foram movidos pela rotina (ver
    // rodarLoteClassificacaoIA); "Negócio concluído" e os das outras etapas
    // esperam esse aval aqui. Só move se a fase ainda for a mesma de quando a IA
    // classificou (senão alguém já mexeu nele) e se for mesmo mudar: repetir a
    // etapa sujaria o histórico e apagaria o motivo de perda.
    if (etapaSugerida && faseHoje === sugestao.faseAtual && faseHoje !== etapaSugerida.etapaLabel) {
      await moverFaseLead(clienteId, sugestao.leadId, etapaSugerida.etapa, etapaSugerida.etapaLabel);
    }
  } else if (etapaSugerida && faseHoje === etapaSugerida.etapaLabel && faseHoje !== sugestao.faseAtual) {
    // Errou e a IA já tinha movido: devolve pra etapa em que o lead estava antes.
    // Na próxima rodada ele é reavaliado. Se estiver em outra fase, alguém mexeu
    // nele manualmente e não desfazemos.
    const anterior = await db.clienteCrmWebhook.findFirst({
      where: { clienteId, etapaLabel: sugestao.faseAtual },
      select: { etapa: true, etapaLabel: true },
    });
    if (anterior) await moverFaseLead(clienteId, sugestao.leadId, anterior.etapa, anterior.etapaLabel);
  }

  revalidatePath(`/clientes/${clienteId}/crm/ia-teste`);
}

export async function desfazerSugestao(id: number, clienteId: number): Promise<void> {
  await db.crmLeadIaSugestao.update({
    where: { id },
    data: { revisado: false, correto: null, anotacao: null },
  });
  revalidatePath(`/clientes/${clienteId}/crm/ia-teste`);
}
