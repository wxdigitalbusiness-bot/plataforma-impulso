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
  "/api/crm/",
  "/api/cron/",
  "/api/externo/", // protegidas por x-api-key dentro de cada rota
  "/_next/static",
  "/_next/image",
  "/r/",
  "/qr/",
  "/l/",
  "/portal",
];

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;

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
