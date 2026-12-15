import { NextRequest, NextResponse } from "next/server";
import { moverFaseLead } from "@/lib/crm-lead-fase";

type Params = { clienteId: string; leadId: string };

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<Params> }
) {
  const { clienteId, leadId } = await params;
  const id = parseInt(clienteId, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  const body = await req.json() as { fase: string; faseLabel: string; motivoPerda?: string };
  const { fase, faseLabel, motivoPerda } = body;
  if (!fase || !faseLabel) {
    return NextResponse.json({ error: "fase e faseLabel são obrigatórios" }, { status: 400 });
  }

  const result = await moverFaseLead(id, leadId, fase, faseLabel, motivoPerda);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 404 });

  return NextResponse.json({ ok: true, capiResult: result.capiResult, googleResult: result.googleResult });
}
