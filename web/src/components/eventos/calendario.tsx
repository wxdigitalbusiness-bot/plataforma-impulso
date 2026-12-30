"use client";

import { formatarDia, gradeDoMes, somarMes } from "@/lib/calendario";

export type EventoCalendario = {
  id: number;
  nomeContratante: string;
  dataEvento: string;
  horaInicio: string | null;
  qtdConvidados: number | null;
  status: string;
};

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const COR: Record<string, { chip: string; ponto: string }> = {
  confirmado: { chip: "bg-violet-100 text-violet-800", ponto: "bg-violet-500" },
  concluido: { chip: "bg-emerald-100 text-emerald-800", ponto: "bg-emerald-500" },
  cancelado: { chip: "bg-neutral-100 text-neutral-500 line-through", ponto: "bg-neutral-300" },
};

const MAX_NO_DIA = 3;

function Seta({ d, label, onClick }: { d: string; label: string; onClick: () => void }) {
  return (
    <button
      type="button" onClick={onClick} aria-label={label}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </button>
  );
}

export function CalendarioEventos({
  eventos, hoje, mes, dia, onMes, onDia,
}: {
  eventos: EventoCalendario[];
  hoje: string; // "YYYY-MM-DD"
  mes: string; // "YYYY-MM"
  dia: string;
  onMes: (mes: string) => void;
  onDia: (dia: string) => void;
}) {
  const porDia = new Map<string, EventoCalendario[]>();
  for (const e of eventos) {
    const d = e.dataEvento.slice(0, 10);
    porDia.set(d, [...(porDia.get(d) ?? []), e]);
  }
  for (const lista of porDia.values()) {
    lista.sort((a, b) => (a.horaInicio ?? "").localeCompare(b.horaInicio ?? ""));
  }

  const doMes = eventos.filter((e) => e.dataEvento.startsWith(mes) && e.status !== "cancelado");
  const convidados = doMes.reduce((s, e) => s + (e.qtdConvidados ?? 0), 0);

  return (
    <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div>
          <h3 className="text-lg font-semibold text-neutral-900 first-letter:uppercase">
            {formatarDia(`${mes}-01`, { month: "long", year: "numeric" })}
          </h3>
          <p className="text-xs text-neutral-500">
            {doMes.length === 0
              ? "Nenhum evento neste mês"
              : `${doMes.length} ${doMes.length === 1 ? "evento" : "eventos"}${convidados > 0 ? ` · ${convidados} convidados` : ""}`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Seta d="M15 19l-7-7 7-7" label="Mês anterior" onClick={() => onMes(somarMes(mes, -1))} />
          <button
            type="button"
            onClick={() => { onMes(hoje.slice(0, 7)); onDia(hoje); }}
            className="h-9 rounded-lg border border-neutral-200 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Hoje
          </button>
          <Seta d="M9 5l7 7-7 7" label="Próximo mês" onClick={() => onMes(somarMes(mes, 1))} />
        </div>
      </header>

      <div className="grid grid-cols-7 border-t border-neutral-200 bg-neutral-50" aria-hidden>
        {SEMANA.map((s) => (
          <span key={s} className="py-2 text-center text-xs font-medium text-neutral-500">{s}</span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-px border-t border-neutral-200 bg-neutral-200">
        {gradeDoMes(mes).map((d) => {
          const lista = porDia.get(d) ?? [];
          const foraDoMes = !d.startsWith(mes);
          return (
            <button
              key={d}
              type="button"
              onClick={() => onDia(d)}
              aria-pressed={d === dia}
              aria-label={`${formatarDia(d, { day: "numeric", month: "long" })}, ${lista.length === 0 ? "sem eventos" : `${lista.length} ${lista.length === 1 ? "evento" : "eventos"}`}`}
              className={`flex min-h-14 min-w-0 flex-col gap-1 p-1 text-left align-top transition-colors focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-violet-600 sm:min-h-24 sm:p-1.5 ${
                foraDoMes ? "bg-neutral-50" : "bg-white"
              } ${d === dia ? "shadow-[inset_0_0_0_2px_var(--color-violet-500)]" : "hover:bg-violet-50"}`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${
                  d === hoje
                    ? "bg-violet-600 font-semibold text-white"
                    : foraDoMes ? "text-neutral-400" : "font-medium text-neutral-700"
                }`}
              >
                {Number(d.slice(8))}
              </span>

              {/* Celular: só bolinhas, o nome não cabe */}
              {lista.length > 0 && (
                <span className="flex flex-wrap gap-0.5 px-1 sm:hidden">
                  {lista.map((e) => (
                    <span key={e.id} className={`h-1.5 w-1.5 rounded-full ${(COR[e.status] ?? COR.confirmado).ponto}`} />
                  ))}
                </span>
              )}

              {lista.slice(0, lista.length > MAX_NO_DIA ? MAX_NO_DIA - 1 : MAX_NO_DIA).map((e) => (
                <span
                  key={e.id}
                  className={`hidden w-full truncate rounded px-1.5 py-0.5 text-[11px] font-medium sm:block ${(COR[e.status] ?? COR.confirmado).chip}`}
                >
                  {e.horaInicio && `${e.horaInicio} `}{e.nomeContratante}
                </span>
              ))}
              {lista.length > MAX_NO_DIA && (
                <span className="hidden px-1.5 text-[11px] text-neutral-500 sm:block">+{lista.length - MAX_NO_DIA + 1} eventos</span>
              )}
            </button>
          );
        })}
      </div>

      <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-neutral-200 px-4 py-2 text-xs text-neutral-500">
        {[["confirmado", "Confirmado"], ["concluido", "Concluído"], ["cancelado", "Cancelado"]].map(([s, label]) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${COR[s].ponto}`} />{label}
          </span>
        ))}
      </footer>
    </section>
  );
}
