import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { RodarLoteButton, SugestaoRow } from "./_ia-teste-client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

type Row = {
  id: number;
  lead_id: string;
  fase_atual: string;
  fase_sugerida: string;
  resumo: string;
  motivo: string;
  revisado: boolean;
  correto: boolean | null;
  anotacao: string | null;
  lead_nome: string | null;
};

export default async function IaTestePage({ params }: Props) {
  const { id } = await params;
  const clienteId = Number(id);
  if (Number.isNaN(clienteId)) notFound();

  const cliente = await db.cliente.findUnique({
    where: { id: clienteId },
    select: { crmIaAtivo: true, n8nClientKey: true },
  });
  if (!cliente?.crmIaAtivo || !cliente.n8nClientKey) notFound();

  const sugestoes = await db.$queryRaw<Row[]>`
    SELECT s.id, s.lead_id, s.fase_atual, s.fase_sugerida, s.resumo, s.motivo, s.revisado, s.correto, s.anotacao,
           fl.lead_nome
    FROM crm_lead_ia_sugestoes s
    LEFT JOIN fb_leads fl ON fl.lead_id = s.lead_id AND lower(fl.client_key) = lower(${cliente.n8nClientKey})
    WHERE s.cliente_id = ${clienteId}
    ORDER BY s.criado_em DESC
  `;

  const pendentes = sugestoes.filter((s) => !s.revisado).length;
  const acertos = sugestoes.filter((s) => s.revisado && s.correto).length;
  const erros = sugestoes.filter((s) => s.revisado && s.correto === false).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-neutral-900">Classificação por IA (teste)</h2>
          <p className="text-xs text-neutral-400">
            {sugestoes.length} classificados · {pendentes} pendente(s) de revisão · {acertos} acerto(s) · {erros} erro(s)
          </p>
        </div>
        <RodarLoteButton clienteId={clienteId} />
      </div>

      <ul className="flex flex-col gap-2">
        {sugestoes.map((s) => (
          <SugestaoRow
            key={s.id}
            id={s.id}
            clienteId={clienteId}
            leadId={s.lead_id}
            leadNome={s.lead_nome ?? ""}
            faseAtual={s.fase_atual}
            faseSugerida={s.fase_sugerida}
            resumo={s.resumo}
            motivo={s.motivo}
            revisado={s.revisado}
            correto={s.correto}
            anotacao={s.anotacao}
          />
        ))}
        {sugestoes.length === 0 && (
          <p className="text-sm text-neutral-400">Nenhuma classificação ainda. Clique em &quot;Rodar lote de 10&quot;.</p>
        )}
      </ul>
    </div>
  );
}
