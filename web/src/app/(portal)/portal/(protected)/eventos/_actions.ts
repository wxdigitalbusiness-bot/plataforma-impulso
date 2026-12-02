"use server";

import { revalidatePath } from "next/cache";
import { getPortalSession } from "@/lib/portal-session";
import { db } from "@/lib/db";

type Result = { ok: true } | { ok: false; erro: string };

// Qualquer usuário do portal do cliente pode registrar quantas pessoas
// de fato compareceram — não depende do nível de acesso.
export async function atualizarConvidadosReal(eventoId: number, qtd: number | null): Promise<Result> {
  const session = await getPortalSession();
  if (!session) return { ok: false, erro: "Sessão expirada." };

  const evento = await db.eventoContrato.findUnique({ where: { id: eventoId }, select: { clienteId: true } });
  if (!evento || evento.clienteId !== session.clienteId) return { ok: false, erro: "Evento não encontrado." };

  await db.eventoContrato.update({ where: { id: eventoId }, data: { qtdConvidadosReal: qtd } });
  revalidatePath("/portal/eventos");
  return { ok: true };
}

// Marcar pagamento como pago/pendente — só quem vê valores (admin e atendente).
export async function marcarPagamentoPortal(
  eventoId: number,
  campo: "sinal" | "restante",
  pago: boolean,
): Promise<Result> {
  const session = await getPortalSession();
  if (!session) return { ok: false, erro: "Sessão expirada." };
  if (session.role !== "admin" && session.role !== "atendente") return { ok: false, erro: "Sem permissão." };

  const evento = await db.eventoContrato.findUnique({ where: { id: eventoId }, select: { clienteId: true } });
  if (!evento || evento.clienteId !== session.clienteId) return { ok: false, erro: "Evento não encontrado." };

  await db.eventoContrato.update({
    where: { id: eventoId },
    data: campo === "sinal"
      ? { sinalPagoEm: pago ? new Date() : null }
      : { restantePagoEm: pago ? new Date() : null },
  });
  revalidatePath("/portal/eventos");
  return { ok: true };
}
