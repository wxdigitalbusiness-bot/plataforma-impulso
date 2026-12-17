import { db } from "@/lib/db";
import { EVOLUTION_API_URL, evoHeaders } from "@/lib/whatsapp-sessions";

type AudioMsgRow = { id: bigint; evolution_msg_id: string | null; de: string };

async function buscarAudioBase64(
  evolutionInstance: string,
  leadId: string,
  msg: AudioMsgRow
): Promise<{ base64: string; mimetype: string } | null> {
  if (!msg.evolution_msg_id) return null;
  const res = await fetch(
    `${EVOLUTION_API_URL}/chat/getBase64FromMediaMessage/${encodeURIComponent(evolutionInstance)}`,
    {
      method: "POST",
      headers: { ...evoHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          key: { id: msg.evolution_msg_id, fromMe: msg.de === "atendente", remoteJid: `${leadId}@s.whatsapp.net` },
        },
        convertToMp4: false,
      }),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { base64?: string; mimetype?: string };
  return data.base64 ? { base64: data.base64, mimetype: data.mimetype ?? "audio/ogg" } : null;
}

async function transcreverComWhisper(buffer: Buffer, mimetype: string): Promise<string | null> {
  const ext = mimetype.includes("ogg") ? "ogg" : mimetype.includes("mp4") || mimetype.includes("m4a") ? "m4a" : "mp3";
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(buffer)], { type: mimetype }), `audio.${ext}`);
  form.append("model", "whisper-1");
  form.append("language", "pt");

  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
  });
  if (!res.ok) {
    console.error("Whisper falhou:", res.status, await res.text().catch(() => ""));
    return null;
  }
  const data = (await res.json()) as { text?: string };
  return data.text?.trim() || null;
}

/**
 * Transcreve e cacheia (coluna crm_mensagens.transcricao) todos os áudios do lead ainda não
 * transcritos. Falha por mensagem nunca derruba o lote — a classificação segue com "[audio]".
 */
export async function transcreverAudiosDoLead(
  clientKey: string,
  leadId: string,
  evolutionInstance: string
): Promise<void> {
  const audios = await db.$queryRaw<AudioMsgRow[]>`
    SELECT id, evolution_msg_id, de FROM crm_mensagens
    WHERE lower(client_key) = lower(${clientKey}) AND lead_id = ${leadId}
      AND tipo = 'audio' AND transcricao IS NULL
  `;
  for (const msg of audios) {
    try {
      const audio = await buscarAudioBase64(evolutionInstance, leadId, msg);
      if (!audio) continue;
      const texto = await transcreverComWhisper(Buffer.from(audio.base64, "base64"), audio.mimetype);
      if (!texto) continue;
      await db.$executeRaw`UPDATE crm_mensagens SET transcricao = ${texto} WHERE id = ${msg.id}`;
    } catch (e) {
      console.error(`Falha ao transcrever áudio (msg ${msg.id}, lead ${leadId}):`, e);
    }
  }
}
