import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { buscarLabelNovoLead } from "@/lib/crm-ia-classificacao";
import { RodarLoteButton, IaTesteList } from "./_ia-teste-client";

export const dynamic = "force-dynamic";

// Até 22/12/2026 os erros eram apagados antes de reclassificar, então contar esse
// período daria uma taxa de acerto falsa, perto de 100%.
const INICIO_TAXA = new Date("2026-12-23T00:00:00-03:00");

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
  criado_em: Date;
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
           s.criado_em, fl.lead_nome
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

  // Dois grupos: "Novo Lead" já é automático; o resto (triagem em diante) ainda está
  // em teste. Conta pela etapa em que o lead estava quando a IA avaliou.
  const faseNovoLead = await buscarLabelNovoLead(clienteId);
  const taxas = [
    { titulo: "Novo Lead", detalhe: "automático", doGrupo: (s: Row) => s.fase_atual === faseNovoLead },
    { titulo: "Triagem em diante", detalhe: "em teste", doGrupo: (s: Row) => s.fase_atual !== faseNovoLead },
  ].map(({ titulo, detalhe, doGrupo }) => {
    const revisadas = sugestoes.filter((s) => s.criado_em >= INICIO_TAXA && s.revisado && doGrupo(s));
    return {
      titulo,
      detalhe,
      revisadas: revisadas.length,
      certas: revisadas.filter((s) => s.correto).length,
      aRevisar: ultimas.filter((s) => !s.revisado && doGrupo(s)).length,
    };
  });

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

      <div>
        <p className="mb-2 text-xs text-neutral-500">
          Taxa de acerto da IA desde {INICIO_TAXA.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
        </p>
        <ul className="flex flex-wrap gap-3">
          {taxas.map((t) => (
            <li key={t.titulo} className="min-w-56 rounded-xl border border-neutral-200 bg-white px-4 py-3">
              <p className="text-sm font-medium text-neutral-700">
                {t.titulo} <span className="text-xs font-normal text-neutral-500">({t.detalhe})</span>
              </p>
              <p className="text-2xl font-semibold text-neutral-900">
                {t.revisadas > 0 ? `${Math.round((t.certas / t.revisadas) * 100)}%` : "—"}
              </p>
              <p className="text-xs text-neutral-500">
                {t.revisadas > 0
                  ? `${t.certas} certas · ${t.revisadas - t.certas} erradas · ${t.aRevisar} para revisar`
                  : `nenhuma revisada · ${t.aRevisar} para revisar`}
              </p>
            </li>
          ))}
        </ul>
      </div>

      <IaTesteList clienteId={clienteId} sugestoes={lista} />
    </div>
  );
}
