"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  criarEvento, atualizarEvento, marcarPagamento, excluirEvento, atualizarStatusEvento,
  type EventoInput, type ItemInput,
} from "./_actions";
import { EnderecoField, EnderecoView } from "@/components/eventos/endereco";
import { NomesField, NomesView } from "@/components/eventos/nomes-field";

type Item = { id: number; nomeItem: string; observacao: string | null };

type Evento = {
  id: number;
  leadId: string | null;
  nomeContratante: string;
  whatsapp: string | null;
  endereco: string | null;
  dataEvento: string;
  horaInicio: string | null;
  horaFim: string | null;
  qtdConvidados: number | null;
  qtdConvidadosReal: number | null;
  valorContrato: number | null;
  sinalPagoEm: string | null;
  restantePagoEm: string | null;
  observacoes: string | null;
  pizzaiolos: string[];
  garcons: string[];
  status: string;
  itens: Item[];
};

type Prefill = { leadId: string; nome: string; whatsapp: string } | null;

const STATUS_OPCOES = ["confirmado", "cancelado", "concluido"];
const STATUS_LABEL: Record<string, string> = { confirmado: "Confirmado", cancelado: "Cancelado", concluido: "Concluído" };

function fmtBRL(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtData(iso: string) {
  const d = new Date(iso);
  const local = new Date(d.getTime() + d.getTimezoneOffset() * 60 * 1000);
  return local.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

function pagamentoInfo(e: Evento) {
  if (e.restantePagoEm) return { label: "Pago", cls: "bg-emerald-100 text-emerald-700" };
  if (e.sinalPagoEm) return { label: "Sinal pago", cls: "bg-amber-100 text-amber-700" };
  return { label: "Sinal pendente", cls: "bg-red-100 text-red-700" };
}

function vazio(): EventoInput {
  return {
    leadId: null, nomeContratante: "", whatsapp: "", endereco: "",
    dataEvento: "", horaInicio: "", horaFim: "", qtdConvidados: null,
    valorContrato: null, observacoes: "", pizzaiolos: [], garcons: [],
    itens: [{ nomeItem: "", observacao: "" }],
  };
}

export function EventosManager({
  clienteId, eventosIniciais, prefill, pizzaiolosConhecidos, garconsConhecidos,
}: {
  clienteId: number; eventosIniciais: Evento[]; prefill: Prefill;
  pizzaiolosConhecidos: string[]; garconsConhecidos: string[];
}) {
  const router = useRouter();
  const [eventos, setEventos] = useState(eventosIniciais);
  const [editando, setEditando] = useState<Evento | null>(null);
  const [form, setForm] = useState<EventoInput | null>(
    prefill ? { ...vazio(), leadId: prefill.leadId, nomeContratante: prefill.nome, whatsapp: prefill.whatsapp } : null,
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function abrirNovo() {
    setEditando(null);
    setForm(vazio());
    setErro(null);
  }

  function abrirEdicao(e: Evento) {
    setEditando(e);
    setForm({
      leadId: e.leadId,
      nomeContratante: e.nomeContratante,
      whatsapp: e.whatsapp ?? "",
      endereco: e.endereco ?? "",
      dataEvento: e.dataEvento.slice(0, 10),
      horaInicio: e.horaInicio ?? "",
      horaFim: e.horaFim ?? "",
      qtdConvidados: e.qtdConvidados,
      valorContrato: e.valorContrato,
      observacoes: e.observacoes ?? "",
      pizzaiolos: e.pizzaiolos,
      garcons: e.garcons,
      itens: e.itens.length > 0
        ? e.itens.map((i) => ({ nomeItem: i.nomeItem, observacao: i.observacao ?? "" }))
        : [{ nomeItem: "", observacao: "" }],
    });
    setErro(null);
  }

  function fechar() {
    setForm(null);
    setEditando(null);
    setErro(null);
  }

  function setItem(idx: number, patch: Partial<ItemInput>) {
    setForm((f) => f && { ...f, itens: f.itens.map((it, i) => (i === idx ? { ...it, ...patch } : it)) });
  }

  function addItem() {
    setForm((f) => f && { ...f, itens: [...f.itens, { nomeItem: "", observacao: "" }] });
  }

  function removerItem(idx: number) {
    setForm((f) => f && { ...f, itens: f.itens.filter((_, i) => i !== idx) });
  }

  async function salvar() {
    if (!form) return;
    setSalvando(true);
    setErro(null);
    try {
      const r = editando
        ? await atualizarEvento(clienteId, editando.id, form)
        : await criarEvento(clienteId, form);
      if (!r.ok) { setErro(r.erro); return; }
      fechar();
      router.refresh();
    } finally {
      setSalvando(false);
    }
  }

  async function togglePagamento(e: Evento, campo: "sinal" | "restante") {
    const pagoAtual = campo === "sinal" ? !!e.sinalPagoEm : !!e.restantePagoEm;
    await marcarPagamento(clienteId, e.id, campo, !pagoAtual);
    router.refresh();
  }

  async function mudarStatus(e: Evento, status: string) {
    setEventos((prev) => prev.map((x) => (x.id === e.id ? { ...x, status } : x)));
    await atualizarStatusEvento(clienteId, e.id, status);
  }

  async function excluir(e: Evento) {
    if (!confirm(`Excluir o evento de "${e.nomeContratante}"? Não pode ser desfeito.`)) return;
    await excluirEvento(clienteId, e.id);
    setEventos((prev) => prev.filter((x) => x.id !== e.id));
  }

  return (
    <div className="space-y-4">
      <button
        onClick={abrirNovo}
        className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
      >
        + Agendar evento
      </button>

      {eventos.length === 0 ? (
        <p className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-400">
          Nenhum evento agendado ainda.
        </p>
      ) : (
        <div className="space-y-3">
          {eventos.map((e) => {
            const pg = pagamentoInfo(e);
            return (
              <div key={e.id} className="rounded-xl border border-neutral-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-neutral-900">{e.nomeContratante}</p>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${pg.cls}`}>{pg.label}</span>
                    </div>
                    <p className="text-xs text-neutral-500">
                      {fmtData(e.dataEvento)}
                      {e.horaInicio && ` · ${e.horaInicio}${e.horaFim ? `–${e.horaFim}` : ""}`}
                      {e.whatsapp && ` · ${e.whatsapp}`}
                    </p>
                    <EnderecoView endereco={e.endereco} />
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <select
                      value={e.status}
                      onChange={(ev) => mudarStatus(e, ev.target.value)}
                      className="rounded-lg border border-neutral-200 px-2 py-1 text-xs"
                    >
                      {STATUS_OPCOES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                    <button onClick={() => abrirEdicao(e)} className="text-xs text-violet-600 hover:underline">Editar</button>
                    <button onClick={() => excluir(e)} className="text-xs text-red-500 hover:underline">Excluir</button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-neutral-600">
                  <span>Convidados: <strong>{e.qtdConvidados ?? "—"}</strong>{e.qtdConvidadosReal != null && <> · compareceram: <strong>{e.qtdConvidadosReal}</strong></>}</span>
                  {e.valorContrato != null && <span>Valor: <strong>{fmtBRL(e.valorContrato)}</strong></span>}
                  <button
                    onClick={() => togglePagamento(e, "sinal")}
                    className={`rounded-full px-2 py-0.5 ${e.sinalPagoEm ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"}`}
                  >
                    {e.sinalPagoEm ? "✓ Sinal pago" : "Marcar sinal pago"}
                  </button>
                  <button
                    onClick={() => togglePagamento(e, "restante")}
                    className={`rounded-full px-2 py-0.5 ${e.restantePagoEm ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"}`}
                  >
                    {e.restantePagoEm ? "✓ Restante pago" : "Marcar restante pago"}
                  </button>
                </div>

                {e.itens.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {e.itens.map((i) => (
                      <li key={i.id} className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs text-neutral-700">
                        {i.nomeItem}
                      </li>
                    ))}
                  </ul>
                )}

                {(e.pizzaiolos.length > 0 || e.garcons.length > 0) && (
                  <div className="mt-2 space-y-0.5">
                    <NomesView label="Pizzaiolo(s)" nomes={e.pizzaiolos} />
                    <NomesView label="Garçom(ns)" nomes={e.garcons} />
                  </div>
                )}

                {e.observacoes && <p className="mt-2 text-xs text-neutral-500">{e.observacoes}</p>}
              </div>
            );
          })}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6">
            <h2 className="mb-4 text-lg font-semibold">{editando ? "Editar evento" : "Agendar evento"}</h2>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-600">Nome do contratante</label>
                <input
                  value={form.nomeContratante}
                  onChange={(e) => setForm({ ...form, nomeContratante: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-600">WhatsApp</label>
                <input
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
                />
              </div>
              <EnderecoField value={form.endereco} onChange={(v) => setForm({ ...form, endereco: v })} />
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-600">Data</label>
                  <input
                    type="date"
                    value={form.dataEvento}
                    onChange={(e) => setForm({ ...form, dataEvento: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-600">Início</label>
                  <input
                    type="time"
                    value={form.horaInicio}
                    onChange={(e) => setForm({ ...form, horaInicio: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-600">Fim</label>
                  <input
                    type="time"
                    value={form.horaFim}
                    onChange={(e) => setForm({ ...form, horaFim: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-600">Qtd. convidados</label>
                  <input
                    type="number" min="0"
                    value={form.qtdConvidados ?? ""}
                    onChange={(e) => setForm({ ...form, qtdConvidados: e.target.value ? parseInt(e.target.value) : null })}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-600">Valor do contrato (R$)</label>
                  <input
                    type="number" step="0.01" min="0"
                    value={form.valorContrato ?? ""}
                    onChange={(e) => setForm({ ...form, valorContrato: e.target.value ? parseFloat(e.target.value) : null })}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-600">Itens / cardápio</label>
                <div className="space-y-2">
                  {form.itens.map((it, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        value={it.nomeItem}
                        onChange={(e) => setItem(idx, { nomeItem: e.target.value })}
                        placeholder="Ex: Pizza de calabresa"
                        className="flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm outline-none focus:border-violet-500"
                      />
                      <button onClick={() => removerItem(idx)} className="px-2 text-neutral-400 hover:text-red-500">✕</button>
                    </div>
                  ))}
                </div>
                <button onClick={addItem} className="mt-2 text-xs text-violet-600 hover:underline">+ adicionar item</button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <NomesField
                  label="Pizzaiolo(s)"
                  placeholder="Nome do pizzaiolo"
                  nomes={form.pizzaiolos}
                  onChange={(nomes) => setForm({ ...form, pizzaiolos: nomes })}
                  sugestoes={pizzaiolosConhecidos}
                />
                <NomesField
                  label="Garçom(ns)"
                  placeholder="Nome do garçom"
                  nomes={form.garcons}
                  onChange={(nomes) => setForm({ ...form, garcons: nomes })}
                  sugestoes={garconsConhecidos}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-600">Observações</label>
                <textarea
                  value={form.observacoes}
                  onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                  rows={2}
                  className="w-full resize-none rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
                />
              </div>
            </div>

            {erro && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{erro}</p>}

            <div className="mt-5 flex gap-2">
              <button onClick={fechar} className="flex-1 rounded-lg border border-neutral-200 py-2 text-sm text-neutral-600 hover:bg-neutral-50">
                Cancelar
              </button>
              <button
                onClick={salvar}
                disabled={salvando}
                className="flex-1 rounded-lg bg-violet-600 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {salvando ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
