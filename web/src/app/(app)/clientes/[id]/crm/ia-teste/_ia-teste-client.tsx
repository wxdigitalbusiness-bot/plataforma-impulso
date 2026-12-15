"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { rodarLote, marcarSugestao } from "./_actions";

export function RodarLoteButton({ clienteId }: { clienteId: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  function onClick() {
    setMsg(null);
    startTransition(async () => {
      const r = await rodarLote(clienteId);
      if (!r.ok) setMsg(`Erro: ${r.erro}`);
      else setMsg(r.processados === 0 ? "Nenhum lead novo pra classificar." : `${r.processados} lead(s) classificado(s).`);
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60"
      >
        {pending ? "Classificando..." : "Rodar lote de 10"}
      </button>
      {msg && <span className="text-sm text-neutral-500">{msg}</span>}
    </div>
  );
}

type Props = {
  id: number;
  clienteId: number;
  leadNome: string;
  faseAtual: string;
  faseSugerida: string;
  resumo: string;
  motivo: string;
  revisado: boolean;
  correto: boolean | null;
  anotacao: string | null;
};

export function SugestaoRow({ id, clienteId, leadNome, faseAtual, faseSugerida, resumo, motivo, revisado, correto, anotacao }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [anotando, setAnotando] = useState(false);
  const [texto, setTexto] = useState("");
  const mudouFase = faseAtual !== faseSugerida;

  function avaliar(ok: boolean, nota: string) {
    startTransition(async () => {
      await marcarSugestao(id, clienteId, ok, nota);
      setAnotando(false);
      router.refresh();
    });
  }

  return (
    <li className="rounded-lg border border-neutral-200 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium text-neutral-800">{leadNome || "(sem nome)"}</p>
          <p className="mt-1 text-sm text-neutral-600">{resumo}</p>
          <p className="mt-1 text-xs text-neutral-400">Motivo: {motivo}</p>
          <p className="mt-2 text-xs">
            <span className="text-neutral-400">{faseAtual}</span>
            {mudouFase && (
              <>
                {" → "}
                <span className="font-medium text-violet-600">{faseSugerida}</span>
              </>
            )}
            {!mudouFase && <span className="ml-1 text-neutral-400">(sem mudança sugerida)</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {revisado ? (
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${correto ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
              {correto ? "✅ acertou" : "❌ errou"}
            </span>
          ) : anotando ? (
            <div className="flex flex-col items-end gap-1">
              <input
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="O que era esperado?"
                className="w-48 rounded border border-neutral-300 px-2 py-1 text-xs outline-none focus:border-red-400"
              />
              <button type="button" disabled={pending} onClick={() => avaliar(false, texto)} className="text-xs font-medium text-red-600 hover:underline">
                Confirmar erro
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" disabled={pending} onClick={() => avaliar(true, "")} className="rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700 hover:bg-green-100">
                ✅ acertou
              </button>
              <button type="button" disabled={pending} onClick={() => setAnotando(true)} className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-600 hover:bg-red-100">
                ❌ errou
              </button>
            </div>
          )}
          {revisado && anotacao && <p className="mt-1 max-w-48 text-xs text-neutral-400">{anotacao}</p>}
        </div>
      </div>
    </li>
  );
}
