"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";

export type ItemInput = { nomeItem: string; observacao: string };

type Result = { ok: true } | { ok: false; erro: string };
type ResultComId = { ok: true; id: number } | { ok: false; erro: string };

export type EventoInput = {
  leadId: string | null;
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

export async function criarEvento(clienteId: number, input: EventoInput): Promise<ResultComId> {
  const nome = input.nomeContratante.trim();
  if (!nome) return { ok: false, erro: "Informe o nome do contratante." };
  if (!input.dataEvento) return { ok: false, erro: "Informe a data do evento." };

  const itens = limparItens(input.itens);
  const evento = await db.eventoContrato.create({
    data: {
      clienteId,
      leadId: input.leadId,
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

  revalidatePath(`/clientes/${clienteId}/eventos`);
  return { ok: true, id: evento.id };
}

export async function atualizarEvento(clienteId: number, id: number, input: EventoInput): Promise<Result> {
  const nome = input.nomeContratante.trim();
  if (!nome) return { ok: false, erro: "Informe o nome do contratante." };
  if (!input.dataEvento) return { ok: false, erro: "Informe a data do evento." };

  const itens = limparItens(input.itens);
  await db.$transaction([
    db.eventoContratoItem.deleteMany({ where: { eventoId: id } }),
    db.eventoContrato.update({
      where: { id },
      data: {
        leadId: input.leadId,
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

  revalidatePath(`/clientes/${clienteId}/eventos`);
  return { ok: true };
}

export async function marcarPagamento(
  clienteId: number,
  id: number,
  campo: "sinal" | "restante",
  pago: boolean,
): Promise<Result> {
  await db.eventoContrato.update({
    where: { id },
    data: campo === "sinal"
      ? { sinalPagoEm: pago ? new Date() : null }
      : { restantePagoEm: pago ? new Date() : null },
  });
  revalidatePath(`/clientes/${clienteId}/eventos`);
  return { ok: true };
}

export async function excluirEvento(clienteId: number, id: number): Promise<Result> {
  await db.eventoContrato.delete({ where: { id } });
  revalidatePath(`/clientes/${clienteId}/eventos`);
  return { ok: true };
}

export async function atualizarStatusEvento(clienteId: number, id: number, status: string): Promise<Result> {
  await db.eventoContrato.update({ where: { id }, data: { status } });
  revalidatePath(`/clientes/${clienteId}/eventos`);
  return { ok: true };
}
