import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { VisibilidadePortalToggle } from "../(perfil)/_visibilidade-toggle";
import { EventosManager } from "./_eventos-manager";
import { getNomesEquipe } from "@/lib/eventos-equipe";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ leadId?: string; nome?: string; whatsapp?: string }>;
};

export default async function EventosPage({ params, searchParams }: Props) {
  const { id } = await params;
  const clienteId = Number(id);
  if (Number.isNaN(clienteId)) notFound();

  const cliente = await db.cliente.findUnique({
    where: { id: clienteId },
    select: { id: true, nome: true, portalMostrarEventos: true },
  });
  if (!cliente) notFound();

  const prefill = await searchParams;

  const [eventosRaw, equipe] = await Promise.all([
    db.eventoContrato.findMany({
      where: { clienteId },
      orderBy: { dataEvento: "asc" },
      include: { itens: true },
    }),
    getNomesEquipe(clienteId),
  ]);

  const eventos = eventosRaw.map((e) => ({
    ...e,
    dataEvento: e.dataEvento.toISOString(),
    valorContrato: e.valorContrato !== null ? Number(e.valorContrato) : null,
    sinalPagoEm: e.sinalPagoEm ? e.sinalPagoEm.toISOString() : null,
    restantePagoEm: e.restantePagoEm ? e.restantePagoEm.toISOString() : null,
  }));

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <Link href={`/clientes/${clienteId}`} className="text-xs text-neutral-500 hover:underline">
            ← {cliente.nome}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Eventos — {cliente.nome}</h1>
          <p className="text-sm text-neutral-500">Contratos e agenda de eventos</p>
        </div>
        <VisibilidadePortalToggle clienteId={clienteId} aba="eventos" visivelInicial={cliente.portalMostrarEventos} />
      </header>

      <EventosManager
        clienteId={clienteId}
        eventosIniciais={eventos}
        pizzaiolosConhecidos={equipe.pizzaiolos}
        garconsConhecidos={equipe.garcons}
        prefill={
          prefill.leadId
            ? { leadId: prefill.leadId, nome: prefill.nome ?? "", whatsapp: prefill.whatsapp ?? "" }
            : null
        }
      />
    </div>
  );
}
