import { NextResponse, type NextRequest } from "next/server";

/**
 * Primera barrera del panel (optimista, sin base): sin cookie de sesión de Auth.js, /panel/* va a
 * /panel/entrar. La autorización de verdad está en `requirePanelUser` (cada página y cada acción).
 */
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/panel/entrar") return NextResponse.next();
  if (SESSION_COOKIES.some((n) => request.cookies.has(n))) return NextResponse.next();
  return NextResponse.redirect(new URL("/panel/entrar", request.url));
}

export const config = { matcher: ["/panel", "/panel/:path*"] };
