// Proxy para mídia de áudio do WhatsApp.
// A URL salva em crm_mensagens para áudio é criptografada (.enc).
// Este endpoint chama a Evolution API para descriptografar e retorna o áudio ao browser.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { EVOLUTION_API_URL, evoHeaders } from "@/lib/whatsapp-sessions";

type Params = { clienteId: string; msgId: string };

// Erros aqui nunca devem usar status 502/503/504: o proxy do EasyPanel intercepta
// esses códigos e troca o corpo pela página genérica "Service is not reachable",
// escondendo a mensagem real. Por isso toda falha abaixo usa 404 com texto simples.
function erroTexto(msg: string, status = 404) {
  return new NextResponse(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<Params> }
) {
  const { clienteId, msgId } = await params;
  const id = parseInt(clienteId, 10);
  if (isNaN(id)) return erroTexto("ID inválido", 400);

  const cliente = await db.cliente.findUnique({
    where: { id },
    select: { n8nClientKey: true, evolutionInstance: true },
  });

  if (!cliente?.n8nClientKey || !cliente.evolutionInstance) {
    return erroTexto("Cliente não encontrado");
  }

  type MsgRow = { evolution_msg_id: string | null; lead_id: string; de: string };
  const rows = await db.$queryRaw<MsgRow[]>`
    SELECT evolution_msg_id, lead_id, de
    FROM crm_mensagens
    WHERE id = ${BigInt(msgId)}
      AND client_key = ${cliente.n8nClientKey}
  `;

  const msg = rows[0];
  if (!msg?.evolution_msg_id) {
    return erroTexto("Mensagem não encontrada");
  }

  const fromMe = msg.de === "atendente";
  const remoteJid = `${msg.lead_id}@s.whatsapp.net`;

  const evoRes = await fetch(
    `${EVOLUTION_API_URL}/chat/getBase64FromMediaMessage/${encodeURIComponent(cliente.evolutionInstance)}`,
    {
      method: "POST",
      headers: { ...evoHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          key: { id: msg.evolution_msg_id, fromMe, remoteJid },
        },
        convertToMp4: false,
      }),
    }
  );

  if (!evoRes.ok) {
    const corpo = await evoRes.text().catch(() => "");
    const expirou = corpo.includes("Failed to fetch stream");
    return erroTexto(
      expirou
        ? "Mídia expirada: o WhatsApp só mantém o arquivo disponível por um tempo limitado e ele não existe mais."
        : "Falha ao buscar mídia na Evolution API."
    );
  }

  const data = await evoRes.json() as { base64?: string; mimetype?: string };

  if (!data.base64) {
    return erroTexto("Mídia não disponível.");
  }

  const buffer = Buffer.from(data.base64, "base64");
  const mimetype = data.mimetype ?? "audio/ogg";

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": mimetype,
      "Content-Length": String(buffer.byteLength),
      "Cache-Control": "private, max-age=3600",
    },
  });
}
