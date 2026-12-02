"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { atualizarConvidadosReal, marcarPagamentoPortal } from "./_actions";

type Evento = {
  id: number;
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
  status: string;
  observacoes: string | null;
  itens: { id: number; nomeItem: string; quantidade: number }[];
};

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

export function EventosPortalList({ eventos, podeVerValor }: { eventos: Evento[]; podeVerValor: boolean }) {
  const router = useRouter();
  const [editandoReal, setEditandoReal] = useState<number | null>(null);
  const [valorReal, setValorReal] = useState("");

  async function salvarReal(eventoId: number) {
    await atualizarConvidadosReal(eventoId, valorReal ? parseInt(valorReal) : null);
    setEditandoReal(null);
    router.refresh();
  }

  async function togglePagamento(e: Evento, campo: "sinal" | "restante") {
    const pagoAtual = campo === "sinal" ? !!e.sinalPagoEm : !!e.restantePagoEm;
    await marcarPagamentoPortal(e.id, campo, !pagoAtual);
    router.refresh();
  }

  if (eventos.length === 0) {
    return (
      <p className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-400">
        Nenhum evento agendado ainda.
      </p>
    );
  }

  return (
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
                {e.endereco && <p className="mt-0.5 text-xs text-neutral-500">{e.endereco}</p>}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-neutral-600">
              <span>Convidados: <strong>{e.qtdConvidados ?? "—"}</strong></span>

              {editandoReal === e.id ? (
                <span className="flex items-center gap-1">
                  Compareceram:
                  <input
                    type="number" min="0" autoFocus
                    value={valorReal}
                    onChange={(ev) => setValorReal(ev.target.value)}
                    onKeyDown={(ev) => { if (ev.key === "Enter") salvarReal(e.id); }}
                    className="w-16 rounded border border-neutral-300 px-1.5 py-0.5"
                  />
                  <button onClick={() => salvarReal(e.id)} className="text-violet-600">✓</button>
                </span>
              ) : (
                <button
                  onClick={() => { setEditandoReal(e.id); setValorReal(String(e.qtdConvidadosReal ?? "")); }}
                  className="rounded-full bg-neutral-100 px-2 py-0.5 hover:bg-neutral-200"
                >
                  Compareceram: <strong>{e.qtdConvidadosReal ?? "informar"}</strong>
                </button>
              )}

              {podeVerValor && e.valorContrato != null && (
                <span>Valor: <strong>{e.valorContrato.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong></span>
              )}

              {podeVerValor ? (
                <>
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
                </>
              ) : null}
            </div>

            {e.itens.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {e.itens.map((i) => (
                  <li key={i.id} className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs text-neutral-700">
                    {i.quantidade}× {i.nomeItem}
                  </li>
                ))}
              </ul>
            )}

            {e.observacoes && <p className="mt-2 text-xs text-neutral-500">{e.observacoes}</p>}
          </div>
        );
      })}
    </div>
  );
}
