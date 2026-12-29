import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buscarValorFechado } from "@/lib/comprovantes";

// GET — valor sugerido pela IA e comprovantes lidos, para a revisão de "Negócio concluído".
export async function GET(_req: NextRequest, { params }: { params: Promise<{ clienteId: string; leadId: string }> }) {
  const { clienteId, leadId } = await params;
  const id = parseInt(clienteId, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  const cliente = await db.cliente.findUnique({ where: { id }, select: { n8nClientKey: true, crmIaAtivo: true } });
  if (!cliente?.n8nClientKey || !cliente.crmIaAtivo) return NextResponse.json({ error: "Cliente não encontrado" }, { status: 404 });

  return NextResponse.json(await buscarValorFechado(cliente.n8nClientKey, leadId));
}
