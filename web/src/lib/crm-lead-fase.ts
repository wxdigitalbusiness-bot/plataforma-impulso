// Move um lead de fase no CRM e dispara as conversões associadas:
// - "qualificado" → Google Ads (lead qualificado)
// - "concluido"   → Meta CAPI + Google Ads (lead convertido)
//
// Extraído da rota /api/crm/[clienteId]/leads/[leadId]/fase pra ser reusado
// também pelo auto-move da revisão de IA (crm-ia-classificacao.ts).

import { db } from "@/lib/db";
import { fireCapiEvent } from "@/lib/capi";
import { fireGoogleConversion } from "@/lib/google-ads";

type LeadCrm = {
  lead_whatsapp: string;
  fase: string;
  ctwa_clid: string | null;
  gclid: string | null;
  wbraid: string | null;
  gbraid: string | null;
};

export type MoverFaseResult =
  | { ok: true; capiResult: { ok: boolean; detail?: string } | null; googleResult: { ok: boolean; detail?: string } | null }
  | { ok: false; error: string };

export async function moverFaseLead(
  clienteId: number,
  leadId: string,
  fase: string,
  faseLabel: string,
  motivoPerda?: string
): Promise<MoverFaseResult> {
  const cliente = await db.cliente.findUnique({
    where: { id: clienteId },
    select: {
      n8nClientKey: true,
      pixelId: true,
      capiToken: true,
      googleAdsCustomerId: true,
      googleConversionActionId: true,
      googleConversionActionIdQualificado: true,
    },
  });
  if (!cliente?.n8nClientKey) return { ok: false, error: "Cliente não encontrado" };

  const clientKey = cliente.n8nClientKey;

  const leads = await db.$queryRaw<LeadCrm[]>`
    SELECT lead_whatsapp, fase, ctwa_clid, gclid, wbraid, gbraid
    FROM fb_leads
    WHERE lead_id = ${leadId}
      AND lower(client_key) = lower(${clientKey})
    LIMIT 1
  `;
  if (leads.length === 0) return { ok: false, error: "Lead não encontrado" };
  const lead = leads[0];

  await db.$executeRaw`
    UPDATE fb_leads
    SET fase = ${faseLabel},
        motivo_perda = CASE WHEN ${fase} = 'perdido' THEN ${motivoPerda ?? null} ELSE motivo_perda END
    WHERE lead_id = ${leadId}
      AND lower(client_key) = lower(${clientKey})
  `;

  await db.$executeRaw`
    UPDATE crm_historico_etapas
    SET saiu_em = NOW()
    WHERE lead_id = ${leadId}
      AND lower(client_key) = lower(${clientKey})
      AND saiu_em IS NULL
  `;
  await db.$executeRaw`
    INSERT INTO crm_historico_etapas (lead_id, client_key, etapa, tipo, entrou_em)
    VALUES (${leadId}, ${clientKey}, ${faseLabel}, 'transicao', NOW())
  `;

  const etapaConfig = await db.clienteCrmWebhook.findFirst({
    where: { clienteId, etapa: fase },
    select: { tipoConversao: true },
  });
  const ehConcluido = etapaConfig?.tipoConversao === "concluido";
  const ehQualificado = etapaConfig?.tipoConversao === "qualificado";
  const hasGoogleClick = lead.gclid || lead.wbraid || lead.gbraid;

  let capiResult: { ok: boolean; detail?: string } | null = null;
  if (ehConcluido && cliente.pixelId && cliente.capiToken) {
    try {
      const result = await fireCapiEvent({
        pixelId: cliente.pixelId,
        capiToken: cliente.capiToken,
        phone: lead.lead_whatsapp,
        ctwaClid: lead.ctwa_clid ?? undefined,
      });
      capiResult = result.ok ? { ok: true } : { ok: false, detail: result.error };
      const capiStatusVal = result.ok ? "ok" : "erro";
      await db.$executeRaw`
        UPDATE fb_leads
        SET capi_status = ${capiStatusVal}, capi_enviado_em = NOW()
        WHERE lead_id = ${leadId}
          AND lower(client_key) = lower(${clientKey})
      `;
    } catch (err) {
      console.error("[CAPI] erro ao disparar:", err);
      capiResult = { ok: false, detail: String(err) };
    }
  }

  let googleResult: { ok: boolean; detail?: string } | null = null;
  if (hasGoogleClick && cliente.googleAdsCustomerId) {
    const actionId = ehConcluido
      ? cliente.googleConversionActionId
      : ehQualificado
        ? cliente.googleConversionActionIdQualificado
        : null;

    if (actionId) {
      try {
        const result = await fireGoogleConversion({
          customerId: cliente.googleAdsCustomerId,
          conversionActionId: actionId,
          gclid: lead.gclid,
          wbraid: lead.wbraid,
          gbraid: lead.gbraid,
        });
        googleResult = result.ok ? { ok: true } : { ok: false, detail: result.error };
        const gconvStatus = result.ok ? "ok" : "erro";
        await db.$executeRaw`
          UPDATE fb_leads
          SET gconv_status = ${gconvStatus}, gconv_enviado_em = NOW()
          WHERE lead_id = ${leadId}
            AND lower(client_key) = lower(${clientKey})
        `;
      } catch (err) {
        console.error("[GOOGLE-CONV] erro ao disparar:", err);
        googleResult = { ok: false, detail: String(err) };
      }
    }
  }

  return { ok: true, capiResult, googleResult };
}
