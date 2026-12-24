"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { rodarLoteClassificacaoIA } from "@/lib/crm-ia-classificacao";
import { moverFaseLead } from "@/lib/crm-lead-fase";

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

export async function marcarSugestao(id: number, clienteId: number, correto: boolean, anotacao: string): Promise<void> {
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
    select: { etapa: true, etapaLabel: true },
  });
  const leadAtual = await db.$queryRaw<{ fase: string }[]>`
    SELECT fl.fase FROM fb_leads fl
    JOIN clientes c ON lower(c.n8n_client_key) = lower(fl.client_key)
    WHERE c.id = ${clienteId} AND fl.lead_id = ${sugestao.leadId}
    LIMIT 1
  `;

  if (correto) {
    // Hoje em dia a maioria das sugestões já move o lead sozinha assim que é
    // classificada (ver rodarLoteClassificacaoIA) — exceto "Negócio concluído",
    // que fica esperando esse aval aqui por disparar conversão pro Meta CAPI.
    // Só move se a fase do lead ainda for a mesma de quando a IA classificou
    // (senão alguém já mexeu nele ou a conversa avançou desde então).
    if (etapaSugerida && leadAtual[0]?.fase === sugestao.faseAtual) {
      await moverFaseLead(clienteId, sugestao.leadId, etapaSugerida.etapa, etapaSugerida.etapaLabel);
    }
  } else {
    // Errou: volta pro "Novo Lead" pra ele ficar elegível de novo na próxima
    // rodada de classificação. Cobre tanto o caso normal (a IA já moveu pra
    // etapaSugerida) quanto "Negócio concluído" (nunca é movido automático,
    // fica esperando essa confirmação — então a fase ainda é a de antes,
    // faseAtual). Só NÃO desfaz se o lead estiver em outra fase: sinal de que
    // alguém já mexeu nele manualmente desde a classificação.
    const faseIntacta =
      leadAtual[0]?.fase === sugestao.faseAtual || (etapaSugerida && leadAtual[0]?.fase === etapaSugerida.etapaLabel);
    if (faseIntacta) {
      const novoLead = await db.clienteCrmWebhook.findFirst({
        where: { clienteId, etapa: "novo_lead" },
        select: { etapa: true, etapaLabel: true },
      });
      if (novoLead && leadAtual[0]?.fase !== novoLead.etapaLabel) {
        await moverFaseLead(clienteId, sugestao.leadId, novoLead.etapa, novoLead.etapaLabel);
      }
    }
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
