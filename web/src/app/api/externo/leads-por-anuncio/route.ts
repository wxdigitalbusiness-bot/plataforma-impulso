// Relatório só de leitura para ferramentas externas (checagens de tráfego, Claude).
// Devolve números somados por anúncio: quantos leads, em que fase estão, quanto foi
// negociado e, opcionalmente, quantos citaram um termo (ex.: cupom) na conversa.
// Não devolve nome, telefone nem texto de mensagem.
//
// GET /api/externo/leads-por-anuncio?cliente=festpizza&desde=2026-12-07&ate=2026-12-17&termos=ROSA,RAIZA
// Header: x-api-key: <RELATORIO_API_KEY>

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const DATA = /^\d{4}-\d{2}-\d{2}$/;

function chaveValida(recebida: string | null): boolean {
  const esperada = process.env.RELATORIO_API_KEY;
  if (!esperada || !recebida) return false; // sem chave configurada, a rota fica fechada
  const a = Buffer.from(recebida);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Linha = {
  ad_id: string | null;
  ad_name: string | null;
  adset_name: string | null;
  campaign_name: string | null;
  fase: string | null;
  leads: number;
  negociado: number;
};

export async function GET(req: NextRequest) {
  if (!chaveValida(req.headers.get("x-api-key"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return await relatorio(req);
  } catch (e) {
    // Só quem tem a chave chega aqui; a mensagem ajuda a diagnosticar sem log do servidor
    console.error("[externo/leads-por-anuncio]", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

async function relatorio(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const cliente = (sp.get("cliente") ?? "").trim();
  const desde = sp.get("desde") ?? "";
  const ate = sp.get("ate") ?? new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  // ponytail: no máximo 5 termos, para a busca nas mensagens não pesar no banco
  const termos = (sp.get("termos") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, 5);

  if (!cliente || !DATA.test(desde) || !DATA.test(ate)) {
    return NextResponse.json(
      { error: "Informe cliente, desde e ate (AAAA-MM-DD)" },
      { status: 400 }
    );
  }

  // Datas no fuso de Brasília: [desde 00:00, ate+1 00:00)
  const inicio = new Date(`${desde}T00:00:00-03:00`);
  const fim = new Date(`${ate}T00:00:00-03:00`);
  fim.setUTCDate(fim.getUTCDate() + 1);

  const linhas = await db.$queryRaw<Linha[]>`
    SELECT
      fl.ad_id,
      MAX(fl.ad_name)       AS ad_name,
      MAX(fl.adset_name)    AS adset_name,
      MAX(fl.campaign_name) AS campaign_name,
      fl.fase,
      COUNT(*)::int         AS leads,
      COALESCE(SUM(neg.valor), 0)::float AS negociado
    FROM fb_leads fl
    LEFT JOIN (
      SELECT lead_id, SUM(valor) AS valor
      FROM crm_historico_negociacao
      WHERE lower(client_key) = lower(${cliente})
      GROUP BY lead_id
    ) neg ON neg.lead_id = fl.lead_id
    WHERE lower(fl.client_key) = lower(${cliente})
      AND NOT fl.eh_colaborador
      AND fl.data_criacao::timestamptz >= ${inicio}
      AND fl.data_criacao::timestamptz <  ${fim}
    GROUP BY fl.ad_id, fl.fase
  `;

  // Agrupa por anúncio (sem anúncio = orgânico, Google ou manual)
  const porAnuncio = new Map<
    string,
    {
      ad_id: string | null;
      ad_name: string | null;
      adset_name: string | null;
      campaign_name: string | null;
      leads: number;
      negociado: number;
      fases: Record<string, number>;
      termos: Record<string, number>;
    }
  >();
  for (const l of linhas) {
    const chave = l.ad_id ?? "sem_anuncio";
    const item =
      porAnuncio.get(chave) ??
      {
        ad_id: l.ad_id,
        ad_name: l.ad_name,
        adset_name: l.adset_name,
        campaign_name: l.campaign_name,
        leads: 0,
        negociado: 0,
        fases: {},
        termos: {},
      };
    item.leads += l.leads;
    item.negociado += l.negociado;
    item.fases[l.fase ?? "sem fase"] = (item.fases[l.fase ?? "sem fase"] ?? 0) + l.leads;
    item.ad_name ??= l.ad_name;
    item.adset_name ??= l.adset_name;
    item.campaign_name ??= l.campaign_name;
    porAnuncio.set(chave, item);
  }

  // Quantos leads (por anúncio) escreveram cada termo em alguma mensagem
  for (const termo of termos) {
    const semAcento = termo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const padrao = `%${semAcento.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const hits = await db.$queryRaw<{ ad_id: string | null; leads: number }[]>`
      SELECT fl.ad_id, COUNT(DISTINCT fl.lead_id)::int AS leads
      FROM fb_leads fl
      JOIN crm_mensagens m
        ON m.lead_id = fl.lead_id AND lower(m.client_key) = lower(${cliente})
      WHERE lower(fl.client_key) = lower(${cliente})
        AND NOT fl.eh_colaborador
        AND fl.data_criacao::timestamptz >= ${inicio}
        AND fl.data_criacao::timestamptz <  ${fim}
        AND m.de = 'lead'
        AND translate(lower(m.conteudo), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') LIKE ${padrao}
      GROUP BY fl.ad_id
    `;
    for (const h of hits) {
      const item = porAnuncio.get(h.ad_id ?? "sem_anuncio");
      if (item) item.termos[termo] = h.leads;
    }
  }

  const anuncios = [...porAnuncio.values()].sort((a, b) => b.leads - a.leads);
  return NextResponse.json({
    cliente,
    desde,
    ate,
    total_leads: anuncios.reduce((s, a) => s + a.leads, 0),
    total_negociado: anuncios.reduce((s, a) => s + a.negociado, 0),
    anuncios,
  });
}
