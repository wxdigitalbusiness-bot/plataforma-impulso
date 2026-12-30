import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { buscarNuncaAvaliados } from "@/lib/crm-ia-classificacao";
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
    WHERE s.cliente_id = ${clienteId} AND fl.eh_colaborador IS NOT TRUE
    ORDER BY s.criado_em DESC
  `;

  // Só a tentativa mais recente de cada lead conta como pendente/erro (vem ordenado
  // da mais nova pra mais antiga); as anteriores ficam só no histórico.
  const vistos = new Set<string>();
  const ultimas = sugestoes.filter((s) => !vistos.has(s.lead_id) && vistos.add(s.lead_id));

  const pendentes = ultimas.filter((s) => !s.revisado).length;
  const acertos = sugestoes.filter((s) => s.revisado && s.correto).length;
  const erros = ultimas.filter((s) => s.revisado && s.correto === false).length;

  // Taxa de acerto por etapa de origem (onde o lead estava quando a IA avaliou),
  // na ordem das colunas do Kanban; etapas que não existem mais vão pro fim.
  const etapas = await db.clienteCrmWebhook.findMany({
    where: { clienteId },
    select: { etapa: true, etapaLabel: true, tipoConversao: true },
    orderBy: { posicao: "asc" },
  });
  const faltam = (await buscarNuncaAvaliados(clienteId, cliente.n8nClientKey, etapas)).length;
  const ordem = etapas.map((e) => e.etapaLabel);
  const posicao = (fase: string) => (ordem.includes(fase) ? ordem.indexOf(fase) : ordem.length);
  const taxas = [...new Set(sugestoes.filter((s) => s.criado_em >= INICIO_TAXA).map((s) => s.fase_atual))]
    .sort((a, b) => posicao(a) - posicao(b))
    .map((fase) => {
      const revisadas = sugestoes.filter((s) => s.criado_em >= INICIO_TAXA && s.fase_atual === fase && s.revisado);
      return {
        fase,
        revisadas: revisadas.length,
        certas: revisadas.filter((s) => s.correto).length,
        aRevisar: ultimas.filter((s) => s.fase_atual === fase && !s.revisado).length,
      };
    });

  // Acertos já foram movidos de verdade no CRM — somem daqui; só ficam
  // pendentes (ainda não revisados) e erros (aguardando reclassificação).
  const concluidas = etapas.filter((e) => e.tipoConversao === "concluido").map((e) => e.etapaLabel);
  const lista = ultimas
    .filter((s) => !(s.revisado && s.correto === true))
    .map((s) => ({
      id: s.id,
      leadId: s.lead_id,
      leadNome: s.lead_nome ?? "",
      faseAtual: s.fase_atual,
      faseSugerida: s.fase_sugerida,
      ehVenda: concluidas.includes(s.fase_sugerida),
      resumo: s.resumo,
      motivo: s.motivo,
      revisado: s.revisado,
      correto: s.correto,
      anotacao: s.anotacao,
    }));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-neutral-900">Classificação por IA (teste)</h2>
          <p className="text-xs text-neutral-400">
            {sugestoes.length} classificados no total · {pendentes} pendente(s) de revisão · {erros} erro(s) aguardando reclassificação · {acertos} já movido(s) no CRM · {faltam} ainda sem classificar
          </p>
        </div>
        <RodarLoteButton clienteId={clienteId} />
      </div>

      {taxas.length > 0 && (
        <div>
          <p className="mb-2 text-xs text-neutral-500">
            Taxa de acerto por etapa em que o lead estava, desde {INICIO_TAXA.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
          </p>
          <ul className="flex flex-wrap gap-2">
            {taxas.map((t) => (
              <li key={t.fase} className="min-w-36 rounded-xl border border-neutral-200 bg-white px-3 py-2">
                <p className="text-xs font-medium text-neutral-600">{t.fase}</p>
                <p className="text-xl font-semibold text-neutral-900">
                  {t.revisadas > 0 ? `${Math.round((t.certas / t.revisadas) * 100)}%` : "—"}
                </p>
                <p className="text-[11px] text-neutral-500">
                  {t.revisadas > 0 ? `${t.certas} de ${t.revisadas} certas` : "nenhuma revisada"}
                </p>
                {t.aRevisar > 0 && <p className="text-[11px] text-amber-600">{t.aRevisar} para revisar</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <IaTesteList clienteId={clienteId} sugestoes={lista} />
    </div>
  );
}
