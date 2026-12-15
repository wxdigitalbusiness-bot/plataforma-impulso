"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { rodarLoteClassificacaoIA } from "@/lib/crm-ia-classificacao";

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
  await db.crmLeadIaSugestao.update({
    where: { id },
    data: { revisado: true, correto, anotacao: anotacao || null },
  });
  revalidatePath(`/clientes/${clienteId}/crm/ia-teste`);
}

export async function desfazerSugestao(id: number, clienteId: number): Promise<void> {
  await db.crmLeadIaSugestao.update({
    where: { id },
    data: { revisado: false, correto: null, anotacao: null },
  });
  revalidatePath(`/clientes/${clienteId}/crm/ia-teste`);
}
