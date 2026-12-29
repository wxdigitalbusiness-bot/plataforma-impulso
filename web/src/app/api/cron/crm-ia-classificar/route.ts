import { NextRequest, NextResponse } from "next/server";
import { lerComprovantesNovos } from "@/lib/comprovantes";
import { perderTriagemSemResposta, rodarLoteClassificacaoIA } from "@/lib/crm-ia-classificacao";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Drena a fila de um cliente (chama o lote repetidamente até não sobrar
// lead elegível), com um teto de segurança pra nunca rodar indefinidamente.
const MAX_LOTES_POR_CLIENTE = 10;

// Piloto da classificação por IA: só Fest Pizza por enquanto. Os outros
// clientes com crm_webhooks configurado nunca passaram pelo ajuste de
// glossário nem pela validação manual — adicionar aqui só depois de repetir
// o mesmo processo de calibração que foi feito pra Fest Pizza.
const CLIENTES_COM_IA_HABILITADA = [8];

export async function POST(req: NextRequest) {
  if (req.headers.get("x-cron-secret") !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const resultado: Record<number, { processados: number; comprovantes?: number; perdidosSemResposta?: number; erro?: string }> = {};
  for (const clienteId of CLIENTES_COM_IA_HABILITADA) {
    let totalProcessados = 0;
    try {
      // Antes da classificação, para a IA já ver na conversa quem pagou.
      const comprovantes = await lerComprovantesNovos(clienteId);
      for (let i = 0; i < MAX_LOTES_POR_CLIENTE; i++) {
        const { processados } = await rodarLoteClassificacaoIA(clienteId);
        totalProcessados += processados;
        if (processados === 0) break;
      }
      const perdidosSemResposta = await perderTriagemSemResposta(clienteId);
      resultado[clienteId] = { processados: totalProcessados, comprovantes, perdidosSemResposta };
    } catch (e) {
      resultado[clienteId] = { processados: totalProcessados, erro: e instanceof Error ? e.message : String(e) };
    }
  }

  console.log("[CRON] crm-ia-classificar:", resultado);
  return NextResponse.json(resultado);
}
