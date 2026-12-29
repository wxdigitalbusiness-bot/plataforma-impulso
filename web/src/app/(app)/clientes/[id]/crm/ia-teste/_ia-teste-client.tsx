"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { rodarLote, marcarSugestao, desfazerSugestao } from "./_actions";
import { MsgBubble } from "@/components/crm/msg-bubble";
import type { ValorFechado } from "@/lib/comprovantes";
import { formatarBRL, parseValorBR } from "@/lib/valor-br";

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

export type Sugestao = {
  id: number;
  leadId: string;
  leadNome: string;
  faseAtual: string;
  faseSugerida: string;
  ehVenda: boolean;
  resumo: string;
  motivo: string;
  revisado: boolean;
  correto: boolean | null;
  anotacao: string | null;
};

type MensagemCrm = {
  id: string;
  de: "lead" | "atendente";
  tipo: string;
  conteudo: string | null;
  media_url: string | null;
  recebida_em: string;
};

function StatusDot({ revisado, correto }: { revisado: boolean; correto: boolean | null }) {
  const cor = !revisado ? "bg-amber-400" : correto ? "bg-green-500" : "bg-red-500";
  const titulo = !revisado ? "Pendente" : correto ? "Acertou" : "Errou";
  return <span title={titulo} className={`h-2 w-2 shrink-0 rounded-full ${cor}`} />;
}

function SugestaoCardMini({ s, isSelected, onClick }: { s: Sugestao; isSelected: boolean; onClick: () => void }) {
  const mudouFase = s.faseAtual !== s.faseSugerida;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-xl border p-3 text-left transition-all ${
        isSelected ? "border-violet-300 bg-violet-50 shadow-sm" : "border-neutral-200 bg-white hover:border-neutral-300 hover:shadow-sm"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900">{s.leadNome || "(sem nome)"}</p>
        <StatusDot revisado={s.revisado} correto={s.correto} />
      </div>
      <p className="mt-1 truncate text-[11px] text-neutral-400">
        {s.faseAtual}
        {mudouFase && ` → ${s.faseSugerida}`}
      </p>
    </button>
  );
}

function ConversaScroll({ clienteId, leadId }: { clienteId: number; leadId: string }) {
  const [carregando, setCarregando] = useState(true);
  const [mensagens, setMensagens] = useState<MensagemCrm[] | null>(null);

  useEffect(() => {
    let cancelado = false;
    setCarregando(true);
    fetch(`/api/crm/${clienteId}/leads/${leadId}/mensagens`)
      .then((res) => res.json())
      .then((data: { mensagens: MensagemCrm[] }) => {
        if (!cancelado) setMensagens(data.mensagens ?? []);
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [clienteId, leadId]);

  return (
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-neutral-50 p-3">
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
  );
}

function ValorDaVenda({
  clienteId,
  leadId,
  valor,
  setValor,
  onCarregado,
}: {
  clienteId: number;
  leadId: string;
  valor: string;
  setValor: (v: string) => void;
  onCarregado: () => void;
}) {
  const [dados, setDados] = useState<ValorFechado | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let cancelado = false;
    fetch(`/api/crm/${clienteId}/leads/${leadId}/valor-fechado`)
      .then((res) => (res.ok ? (res.json() as Promise<ValorFechado>) : Promise.reject(res.status)))
      .then((d) => {
        if (cancelado) return;
        setDados(d);
        if (d.sugestao?.valor) setValor(d.sugestao.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      })
      .catch(() => {
        if (!cancelado) setFalhou(true);
      })
      .finally(() => {
        if (!cancelado) onCarregado();
      });
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, leadId]);

  if (!dados && !falhou) return <p className="mb-3 text-xs text-neutral-500">Procurando o valor e os comprovantes...</p>;

  const total = dados?.jaLancado ?? parseValorBR(valor);
  const pago = dados?.pagamentos.reduce((s, p) => s + p.valor, 0) ?? 0;

  return (
    <div className="mb-3 space-y-1.5 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">
      {dados?.jaLancado ? (
        <p>
          Valor já lançado no CRM: <strong>{formatarBRL(dados.jaLancado)}</strong>. Para mudar, abra a conversa do lead.
        </p>
      ) : (
        <>
          <label className="flex items-center gap-2">
            <span className="font-medium">Valor total da festa: R$</span>
            <input
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              inputMode="decimal"
              placeholder="0,00"
              className="w-28 rounded border border-neutral-300 bg-white px-2 py-1 text-sm outline-none focus:border-violet-500"
            />
          </label>
          {valor.trim() && total === null && <p className="text-red-600">Valor inválido. Use o formato 2.535,00.</p>}
          {dados?.sugestao?.valor && dados.sugestao.trecho && <p>Trecho da conversa: &ldquo;{dados.sugestao.trecho}&rdquo;</p>}
          {!dados?.sugestao?.valor && <p>A IA não achou o valor com segurança. Digite, ou deixe em branco.</p>}
        </>
      )}
      {pago > 0 ? (
        <p>
          Comprovantes lidos:{" "}
          {dados?.pagamentos
            .map((p) => `${formatarBRL(p.valor)} (${new Date(p.data).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })})`)
            .join(" + ")}
          {total !== null && (
            <strong>
              {" "}
              = {Math.round((pago / total) * 100)}% do total
              {pago < total && ` · falta ${formatarBRL(total - pago)}`}
              {pago > total && " · passou do total, confira"}
            </strong>
          )}
        </p>
      ) : (
        <p>Nenhum comprovante lido.</p>
      )}
    </div>
  );
}

function SugestaoDetail({
  clienteId,
  s,
  onAvaliado,
  onDesfeito,
}: {
  clienteId: number;
  s: Sugestao;
  onAvaliado: () => void;
  onDesfeito: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [anotando, setAnotando] = useState(false);
  const [texto, setTexto] = useState("");
  const [valor, setValor] = useState("");
  // Segura o "acertou" até o valor chegar, senão a venda seria aprovada sem ele.
  const [buscandoValor, setBuscandoValor] = useState(s.ehVenda && !s.revisado);
  const valorInvalido = valor.trim() !== "" && parseValorBR(valor) === null;
  const mudouFase = s.faseAtual !== s.faseSugerida;

  function avaliar(ok: boolean, nota: string) {
    startTransition(async () => {
      await marcarSugestao(s.id, clienteId, ok, nota, ok ? valor : "");
      setAnotando(false);
      setTexto("");
      onAvaliado();
    });
  }

  function desfazer() {
    startTransition(async () => {
      await desfazerSugestao(s.id, clienteId);
      onDesfeito();
    });
  }

  return (
    <div className="flex h-[600px] flex-col rounded-xl border border-neutral-200 bg-white">
      <div className="shrink-0 border-b border-neutral-100 p-4">
        <p className="font-medium text-neutral-800">{s.leadNome || "(sem nome)"}</p>
        <p className="mt-1 text-sm text-neutral-600">{s.resumo}</p>
        <p className="mt-1 text-xs text-neutral-400">Motivo: {s.motivo}</p>
        <p className="mt-2 text-xs">
          <span className="text-neutral-400">{s.faseAtual}</span>
          {mudouFase ? (
            <>
              {" → "}
              <span className="font-medium text-violet-600">{s.faseSugerida}</span>
            </>
          ) : (
            <span className="ml-1 text-neutral-400">(sem mudança sugerida)</span>
          )}
        </p>
      </div>

      <ConversaScroll key={s.leadId} clienteId={clienteId} leadId={s.leadId} />

      <div className="shrink-0 border-t border-neutral-100 p-4">
        {s.ehVenda && !s.revisado && !anotando && (
          <ValorDaVenda clienteId={clienteId} leadId={s.leadId} valor={valor} setValor={setValor} onCarregado={() => setBuscandoValor(false)} />
        )}
        {s.revisado ? (
          <div className="flex items-center justify-between gap-3">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.correto ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
              {s.correto ? "✅ acertou" : "❌ errou"}
            </span>
            {s.anotacao && <p className="flex-1 text-xs text-neutral-400">{s.anotacao}</p>}
            <button type="button" disabled={pending} onClick={desfazer} className="shrink-0 text-xs text-neutral-400 hover:text-neutral-600 hover:underline">
              Desfazer
            </button>
          </div>
        ) : anotando ? (
          <div className="flex flex-col gap-2">
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="O que era esperado? (pode ditar)"
              rows={3}
              autoFocus
              className="w-full resize-none rounded border border-neutral-300 px-2 py-1 text-sm outline-none focus:border-red-400"
            />
            <div className="flex justify-end gap-3">
              <button type="button" disabled={pending} onClick={() => setAnotando(false)} className="text-xs text-neutral-400 hover:underline">
                Cancelar
              </button>
              <button type="button" disabled={pending} onClick={() => avaliar(false, texto)} className="text-xs font-medium text-red-600 hover:underline">
                Confirmar erro
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <button type="button" disabled={pending || buscandoValor || valorInvalido} onClick={() => avaliar(true, "")} className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700 hover:bg-green-100 disabled:opacity-50">
              ✅ acertou
            </button>
            <button type="button" disabled={pending} onClick={() => setAnotando(true)} className="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-100">
              ❌ errou
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function IaTesteList({ clienteId, sugestoes }: { clienteId: number; sugestoes: Sugestao[] }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<number | null>(
    sugestoes.find((s) => !s.revisado)?.id ?? sugestoes[0]?.id ?? null
  );
  const selected = sugestoes.find((s) => s.id === selectedId) ?? null;

  function onAvaliado(currentId: number) {
    const idx = sugestoes.findIndex((s) => s.id === currentId);
    const proximo = sugestoes.slice(idx + 1).find((s) => !s.revisado) ?? sugestoes.find((s) => !s.revisado && s.id !== currentId);
    if (proximo) setSelectedId(proximo.id);
    router.refresh();
  }

  if (sugestoes.length === 0) {
    return <p className="text-sm text-neutral-400">Nenhuma classificação ainda. Clique em &quot;Rodar lote de 10&quot;.</p>;
  }

  return (
    <div className="flex items-start gap-4">
      <ul className="flex h-[600px] w-72 shrink-0 flex-col gap-2 overflow-y-auto">
        {sugestoes.map((s) => (
          <li key={s.id}>
            <SugestaoCardMini s={s} isSelected={s.id === selectedId} onClick={() => setSelectedId(s.id)} />
          </li>
        ))}
      </ul>
      <div className="min-w-0 flex-1">
        {selected ? (
          <SugestaoDetail key={selected.id} clienteId={clienteId} s={selected} onAvaliado={() => onAvaliado(selected.id)} onDesfeito={() => router.refresh()} />
        ) : (
          <p className="text-sm text-neutral-400">Selecione um lead na lista.</p>
        )}
      </div>
    </div>
  );
}
