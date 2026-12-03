"use server";

import { revalidatePath } from "next/cache";
import { getPortalSession } from "@/lib/portal-session";
import { db } from "@/lib/db";

type Result = { ok: true } | { ok: false; erro: string };
type ResultComId = { ok: true; id: number } | { ok: false; erro: string };

export type ItemInput = { nomeItem: string; observacao: string };

export type EventoInput = {
  nomeContratante: string;
  whatsapp: string;
  endereco: string;
  dataEvento: string; // "YYYY-MM-DD"
  horaInicio: string;
  horaFim: string;
  qtdConvidados: number | null;
  valorContrato: number | null;
  observacoes: string;
  pizzaiolos: string[];
  garcons: string[];
  itens: ItemInput[];
};

function limparItens(itens: ItemInput[]) {
  return itens
    .map((i) => ({ nomeItem: i.nomeItem.trim(), observacao: i.observacao.trim() || null }))
    .filter((i) => i.nomeItem);
}

function limparNomes(nomes: string[]) {
  return nomes.map((n) => n.trim()).filter(Boolean);
}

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

// --- a partir daqui: criar/editar/excluir evento, restrito a admin ---

export async function criarEventoPortal(input: EventoInput): Promise<ResultComId> {
  const session = await getPortalSession();
  if (!session) return { ok: false, erro: "Sessão expirada." };
  if (session.role !== "admin") return { ok: false, erro: "Sem permissão." };

  const nome = input.nomeContratante.trim();
  if (!nome) return { ok: false, erro: "Informe o nome do contratante." };
  if (!input.dataEvento) return { ok: false, erro: "Informe a data do evento." };

  const itens = limparItens(input.itens);
  const evento = await db.eventoContrato.create({
    data: {
      clienteId: session.clienteId,
      nomeContratante: nome,
      whatsapp: input.whatsapp.trim() || null,
      endereco: input.endereco.trim() || null,
      dataEvento: new Date(`${input.dataEvento}T00:00:00Z`),
      horaInicio: input.horaInicio.trim() || null,
      horaFim: input.horaFim.trim() || null,
      qtdConvidados: input.qtdConvidados,
      valorContrato: input.valorContrato,
      observacoes: input.observacoes.trim() || null,
      pizzaiolos: limparNomes(input.pizzaiolos),
      garcons: limparNomes(input.garcons),
      itens: { create: itens },
    },
  });

  revalidatePath("/portal/eventos");
  return { ok: true, id: evento.id };
}

export async function atualizarEventoPortal(id: number, input: EventoInput): Promise<Result> {
  const session = await getPortalSession();
  if (!session) return { ok: false, erro: "Sessão expirada." };
  if (session.role !== "admin") return { ok: false, erro: "Sem permissão." };

  const evento = await db.eventoContrato.findUnique({ where: { id }, select: { clienteId: true } });
  if (!evento || evento.clienteId !== session.clienteId) return { ok: false, erro: "Evento não encontrado." };

  const nome = input.nomeContratante.trim();
  if (!nome) return { ok: false, erro: "Informe o nome do contratante." };
  if (!input.dataEvento) return { ok: false, erro: "Informe a data do evento." };

  const itens = limparItens(input.itens);
  await db.$transaction([
    db.eventoContratoItem.deleteMany({ where: { eventoId: id } }),
    db.eventoContrato.update({
      where: { id },
      data: {
        nomeContratante: nome,
        whatsapp: input.whatsapp.trim() || null,
        endereco: input.endereco.trim() || null,
        dataEvento: new Date(`${input.dataEvento}T00:00:00Z`),
        horaInicio: input.horaInicio.trim() || null,
        horaFim: input.horaFim.trim() || null,
        qtdConvidados: input.qtdConvidados,
        valorContrato: input.valorContrato,
        observacoes: input.observacoes.trim() || null,
        pizzaiolos: limparNomes(input.pizzaiolos),
        garcons: limparNomes(input.garcons),
        itens: { create: itens },
      },
    }),
  ]);

  revalidatePath("/portal/eventos");
  return { ok: true };
}

export async function excluirEventoPortal(id: number): Promise<Result> {
  const session = await getPortalSession();
  if (!session) return { ok: false, erro: "Sessão expirada." };
  if (session.role !== "admin") return { ok: false, erro: "Sem permissão." };

  const evento = await db.eventoContrato.findUnique({ where: { id }, select: { clienteId: true } });
  if (!evento || evento.clienteId !== session.clienteId) return { ok: false, erro: "Evento não encontrado." };

  await db.eventoContrato.delete({ where: { id } });
  revalidatePath("/portal/eventos");
  return { ok: true };
}

export async function atualizarStatusEventoPortal(id: number, status: string): Promise<Result> {
  const session = await getPortalSession();
  if (!session) return { ok: false, erro: "Sessão expirada." };
  if (session.role !== "admin") return { ok: false, erro: "Sem permissão." };

  const evento = await db.eventoContrato.findUnique({ where: { id }, select: { clienteId: true } });
  if (!evento || evento.clienteId !== session.clienteId) return { ok: false, erro: "Evento não encontrado." };

  await db.eventoContrato.update({ where: { id }, data: { status } });
  revalidatePath("/portal/eventos");
  return { ok: true };
}
