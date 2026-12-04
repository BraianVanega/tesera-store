import { NextResponse, type NextRequest } from "next/server";
import { PRELAUNCH, prelaunchDecision } from "@/lib/prelaunch";

/**
 * 1. Modo pre-lanzamiento (`PRELAUNCH_KEY`, ver src/lib/prelaunch.ts): tienda cerrada y noindex.
 * 2. Primera barrera del panel (optimista, sin base): sin cookie de sesión de Auth.js, /panel/* va
 *    a /panel/entrar. La autorización de verdad está en `requirePanelPage` / `requirePanelAction`.
 *    `/panel` a secas va a la bandeja "Hoy" (acá y no en la página, para no prerenderizar un
 *    redirect).
 */
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function proxy(request: NextRequest) {
  const key = process.env.PRELAUNCH_KEY || undefined;
  const res = route(request, key);
  if (key) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

function route(request: NextRequest, key: string | undefined): NextResponse {
  const { pathname, searchParams } = request.nextUrl;
  const decision = prelaunchDecision({
    key,
    pathname,
    param: searchParams.get(PRELAUNCH.param),
    cookie: request.cookies.get(PRELAUNCH.cookie)?.value,
  });
  if (decision === "grant") {
    const clean = request.nextUrl.clone();
    clean.searchParams.delete(PRELAUNCH.param);
    const res = NextResponse.redirect(clean);
    res.cookies.set(PRELAUNCH.cookie, key!, {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: PRELAUNCH.cookieMaxAge,
    });
    return res;
  }
  if (decision === "gate") return NextResponse.rewrite(new URL(PRELAUNCH.page, request.url));

  if (pathname !== "/panel" && !pathname.startsWith("/panel/")) return NextResponse.next();
  if (pathname === "/panel/entrar") return NextResponse.next();
  if (SESSION_COOKIES.some((n) => request.cookies.has(n))) {
    if (pathname === "/panel" || pathname === "/panel/") {
      return NextResponse.redirect(new URL("/panel/hoy", request.url));
    }
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/panel/entrar", request.url));
}

// Todo menos los assets de Next (el resto de las exenciones están en prelaunchExempt).
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
