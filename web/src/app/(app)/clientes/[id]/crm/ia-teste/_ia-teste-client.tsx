"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { rodarLote, marcarSugestao, desfazerSugestao } from "./_actions";
import { MsgBubble } from "@/components/crm/msg-bubble";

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

type MensagemCrm = {
  id: string;
  de: "lead" | "atendente";
  tipo: string;
  conteudo: string | null;
  media_url: string | null;
  recebida_em: string;
};

function ConversaInline({ clienteId, leadId }: { clienteId: number; leadId: string }) {
  const [aberta, setAberta] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [mensagens, setMensagens] = useState<MensagemCrm[] | null>(null);

  async function toggle() {
    if (aberta) { setAberta(false); return; }
    setAberta(true);
    if (mensagens === null) {
      setCarregando(true);
      try {
        const res = await fetch(`/api/crm/${clienteId}/leads/${leadId}/mensagens`);
        const data = await res.json() as { mensagens: MensagemCrm[] };
        setMensagens(data.mensagens ?? []);
      } finally {
        setCarregando(false);
      }
    }
  }

  return (
    <div className="mt-2">
      <button type="button" onClick={toggle} className="text-xs font-medium text-violet-600 hover:underline">
        {aberta ? "Ocultar conversa" : "Ver conversa"}
      </button>
      {aberta && (
        <div className="mt-2 max-h-72 space-y-2 overflow-y-auto rounded-lg border border-neutral-100 bg-neutral-50 p-3">
          {carregando ? (
            <p className="text-xs text-neutral-400">Carregando...</p>
          ) : mensagens && mensagens.length > 0 ? (
            mensagens.map((m) => (
              <MsgBubble
                key={m.id}
                de={m.de}
                tipo={m.tipo}
                conteudo={m.conteudo}
                mediaUrl={m.media_url}
                recebidaEm={new Date(m.recebida_em)}
                clienteId={clienteId}
                msgId={m.id}
              />
            ))
          ) : (
            <p className="text-xs text-neutral-400">Nenhuma mensagem registrada.</p>
          )}
        </div>
      )}
    </div>
  );
}

type Props = {
  id: number;
  clienteId: number;
  leadId: string;
  leadNome: string;
  faseAtual: string;
  faseSugerida: string;
  resumo: string;
  motivo: string;
  revisado: boolean;
  correto: boolean | null;
  anotacao: string | null;
};

export function SugestaoRow({ id, clienteId, leadId, leadNome, faseAtual, faseSugerida, resumo, motivo, revisado, correto, anotacao }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [anotando, setAnotando] = useState(false);
  const [texto, setTexto] = useState("");
  const mudouFase = faseAtual !== faseSugerida;

  function avaliar(ok: boolean, nota: string) {
    startTransition(async () => {
      await marcarSugestao(id, clienteId, ok, nota);
      setAnotando(false);
      setTexto("");
      router.refresh();
    });
  }

  function desfazer() {
    startTransition(async () => {
      await desfazerSugestao(id, clienteId);
      router.refresh();
    });
  }

  return (
    <li className="rounded-lg border border-neutral-200 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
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
          <ConversaInline clienteId={clienteId} leadId={leadId} />
        </div>
        <div className="shrink-0 text-right">
          {revisado ? (
            <div className="flex flex-col items-end gap-1">
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${correto ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
                {correto ? "✅ acertou" : "❌ errou"}
              </span>
              {anotacao && <p className="max-w-56 text-right text-xs text-neutral-400">{anotacao}</p>}
              <button type="button" disabled={pending} onClick={desfazer} className="text-[11px] text-neutral-400 hover:text-neutral-600 hover:underline">
                Desfazer
              </button>
            </div>
          ) : anotando ? (
            <div className="flex w-56 flex-col items-end gap-1">
              <textarea
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="O que era esperado? (pode ditar)"
                rows={3}
                autoFocus
                className="w-full resize-none rounded border border-neutral-300 px-2 py-1 text-xs outline-none focus:border-red-400"
              />
              <div className="flex gap-2">
                <button type="button" disabled={pending} onClick={() => setAnotando(false)} className="text-xs text-neutral-400 hover:underline">
                  Cancelar
                </button>
                <button type="button" disabled={pending} onClick={() => avaliar(false, texto)} className="text-xs font-medium text-red-600 hover:underline">
                  Confirmar erro
                </button>
              </div>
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
        </div>
      </div>
    </li>
  );
}
