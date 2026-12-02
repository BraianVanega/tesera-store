import { NextResponse, type NextRequest } from "next/server";

/**
 * Primera barrera del panel (optimista, sin base): sin cookie de sesión de Auth.js, /panel/* va a
 * /panel/entrar. La autorización de verdad está en `requirePanelPage` / `requirePanelAction`.
 * `/panel` a secas va a la bandeja "Hoy" (acá y no en la página, para no prerenderizar un redirect).
 */
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/panel/entrar") return NextResponse.next();
  if (SESSION_COOKIES.some((n) => request.cookies.has(n))) {
    if (request.nextUrl.pathname === "/panel" || request.nextUrl.pathname === "/panel/") {
      return NextResponse.redirect(new URL("/panel/hoy", request.url));
    }
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/panel/entrar", request.url));
}

export const config = { matcher: ["/panel", "/panel/:path*"] };
