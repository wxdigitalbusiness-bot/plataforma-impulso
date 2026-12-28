import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { RodarLoteButton, IaTesteList } from "./_ia-teste-client";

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

  // Só a tentativa mais recente de cada lead conta como pendente/erro (vem ordenado
  // da mais nova pra mais antiga); as anteriores ficam só no histórico.
  const vistos = new Set<string>();
  const ultimas = sugestoes.filter((s) => !vistos.has(s.lead_id) && vistos.add(s.lead_id));

  const pendentes = ultimas.filter((s) => !s.revisado).length;
  const acertos = sugestoes.filter((s) => s.revisado && s.correto).length;
  const erros = ultimas.filter((s) => s.revisado && s.correto === false).length;

  // Acertos já foram movidos de verdade no CRM — somem daqui; só ficam
  // pendentes (ainda não revisados) e erros (aguardando reclassificação).
  const lista = ultimas
    .filter((s) => !(s.revisado && s.correto === true))
    .map((s) => ({
      id: s.id,
      leadId: s.lead_id,
      leadNome: s.lead_nome ?? "",
      faseAtual: s.fase_atual,
      faseSugerida: s.fase_sugerida,
      resumo: s.resumo,
      motivo: s.motivo,
      revisado: s.revisado,
      correto: s.correto,
      anotacao: s.anotacao,
    }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-neutral-900">Classificação por IA (teste)</h2>
          <p className="text-xs text-neutral-400">
            {sugestoes.length} classificados no total · {pendentes} pendente(s) de revisão · {erros} erro(s) aguardando reclassificação · {acertos} já movido(s) no CRM
          </p>
        </div>
        <RodarLoteButton clienteId={clienteId} />
      </div>

      <IaTesteList clienteId={clienteId} sugestoes={lista} />
    </div>
  );
}
