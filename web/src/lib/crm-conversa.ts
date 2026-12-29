import { db } from "@/lib/db";

type MensagemRow = { de: string; conteudo: string | null; tipo: string; transcricao: string | null };

/** Conversa inteira do lead em texto, com áudios transcritos e comprovantes já lidos. */
export async function buscarConversa(clientKey: string, leadId: string): Promise<string> {
  const msgs = await db.$queryRaw<MensagemRow[]>`
    SELECT de, conteudo, tipo, transcricao FROM crm_mensagens
    WHERE lower(client_key) = lower(${clientKey}) AND lead_id = ${leadId}
    ORDER BY recebida_em ASC
  `;
  if (msgs.length === 0) return "(sem mensagens registradas)";
  // Junta os dois: em documento, "conteudo" é só o nome do arquivo.
  return msgs.map((m) => `${m.de}: ${[m.conteudo, m.transcricao].filter(Boolean).join(" ") || `[${m.tipo}]`}`).join("\n");
}
