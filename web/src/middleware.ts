import { auth } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { ABAS_PERMITIDAS_PORTAL } from "@/lib/portal-acesso";

async function checarRestricaoPortal(req: NextRequest): Promise<NextResponse | null> {
  const path = req.nextUrl.pathname;
  if (path === "/portal/login" || path.startsWith("/portal/acesso")) return null;

  const token = req.cookies.get("portal_session")?.value;
  if (!token) return null; // sem sessão: cada página redireciona pro login

  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.AUTH_SECRET!));
    const role = (payload as { role?: string }).role ?? "";
    const permitidas = ABAS_PERMITIDAS_PORTAL[role];
    if (!permitidas) return null; // admin/operador/etc: sem restrição de rota

    if (!permitidas.some((p) => path.startsWith(p))) {
      return NextResponse.redirect(new URL(permitidas[0], req.url));
    }
  } catch {
    // token inválido: deixa a própria página tratar (redireciona pro login)
  }
  return null;
}

const PUBLIC_PREFIXES = [
  "/api/auth",
  "/api/w/",
  "/api/whatsapp/qr/",
  "/api/webhooks/",
  "/api/cron/",
  "/api/externo/", // protegidas por x-api-key dentro de cada rota
  "/_next/static",
  "/_next/image",
  "/r/",
  "/qr/",
  "/l/",
  "/portal",
];

// /api/crm/[clienteId]/...: exige login da agência OU sessão do portal do próprio cliente.
async function protegerApiCrm(req: NextRequest): Promise<Response> {
  const token = req.cookies.get("portal_session")?.value;
  if (token) {
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.AUTH_SECRET!));
      const p = payload as { role?: string; clienteId?: number };
      const clienteId = req.nextUrl.pathname.split("/")[3];
      const permitidas = ABAS_PERMITIDAS_PORTAL[p.role ?? ""];
      if (String(p.clienteId) === clienteId && (!permitidas || permitidas.includes("/portal/leads"))) {
        return NextResponse.next();
      }
    } catch {
      // token inválido: cai no login da agência
    }
  }
  const res = await (auth as unknown as (req: NextRequest) => Promise<Response>)(req);
  const redirecionou = res.status >= 300 && res.status < 400 && !!res.headers.get("location");
  return redirecionou ? NextResponse.json({ error: "Não autorizado" }, { status: 401 }) : res;
}

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;

  if (path.startsWith("/api/crm/")) return protegerApiCrm(req);

  if (path.startsWith("/portal")) {
    const bloqueio = await checarRestricaoPortal(req);
    if (bloqueio) return bloqueio;
  }

  if (PUBLIC_PREFIXES.some((p) => path.startsWith(p))) {
    return NextResponse.next();
  }
  return (auth as unknown as (req: NextRequest) => Promise<Response>)(req);
}

export const config = {
  matcher: ["/((?!favicon.ico|.*\\.svg|.*\\.png).*)"],
};
