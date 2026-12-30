import { getPortalSession } from "@/lib/portal-session";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { EventosPortalList } from "./_eventos-portal-list";
import { getNomesEquipe } from "@/lib/eventos-equipe";

export const dynamic = "force-dynamic";

export default async function PortalEventosPage() {
  const session = await getPortalSession();
  if (!session) redirect("/portal/login");

  const podeVerValor = session.role === "admin" || session.role === "atendente";
  const podeEditar = session.role === "admin";

  const [eventosRaw, equipe] = await Promise.all([
    db.eventoContrato.findMany({
      where: { clienteId: session.clienteId },
      orderBy: { dataEvento: "asc" },
      include: { itens: true },
    }),
    getNomesEquipe(session.clienteId),
  ]);

  const eventos = eventosRaw.map((e) => ({
    id: e.id,
    nomeContratante: e.nomeContratante,
    whatsapp: e.whatsapp,
    endereco: e.endereco,
    dataEvento: e.dataEvento.toISOString(),
    horaInicio: e.horaInicio,
    horaFim: e.horaFim,
    qtdConvidados: e.qtdConvidados,
    qtdConvidadosReal: e.qtdConvidadosReal,
    valorContrato: podeVerValor && e.valorContrato !== null ? Number(e.valorContrato) : null,
    sinalPagoEm: e.sinalPagoEm ? e.sinalPagoEm.toISOString() : null,
    restantePagoEm: e.restantePagoEm ? e.restantePagoEm.toISOString() : null,
    status: e.status,
    observacoes: e.observacoes,
    pizzaiolos: e.pizzaiolos,
    garcons: e.garcons,
    itens: e.itens.map((i) => ({ id: i.id, nomeItem: i.nomeItem })),
  }));

  return (
    <EventosPortalList
      eventos={eventos} podeVerValor={podeVerValor} podeEditar={podeEditar}
      hoje={new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}
      pizzaiolosConhecidos={equipe.pizzaiolos} garconsConhecidos={equipe.garcons}
    />
  );
}
