/**
 * Modo pre-lanzamiento (Brai, 03/12): con `PRELAUNCH_KEY` cargada, la tienda queda cerrada.
 * Sin la cookie de acceso, cualquier página muestra "muy pronto" (nadie puede comprar) y todo el
 * sitio lleva noindex. Se entra una vez con `/?acceso=<llave>` (deja la cookie). Para lanzar:
 * borrar la variable y redeployar. Puro: lo usa `src/proxy.ts`.
 */

export const PRELAUNCH = {
  cookie: "tsr_acceso",
  param: "acceso",
  page: "/muy-pronto",
  cookieMaxAge: 60 * 60 * 24 * 90, // 90 días
} as const;

export type PrelaunchDecision = "pass" | "grant" | "gate";

/** Rutas que nunca se cierran: el panel (tiene login propio), webhooks, crons, Auth.js y assets. */
export function prelaunchExempt(pathname: string): boolean {
  return (
    pathname === PRELAUNCH.page ||
    pathname === "/panel" ||
    pathname.startsWith("/panel/") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/opengraph-image") ||
    pathname === "/robots.txt" ||
    /\.[a-z0-9]+$/i.test(pathname) // archivos estáticos (favicon, imágenes)
  );
}

export function prelaunchDecision(args: {
  key: string | undefined;
  pathname: string;
  param: string | null;
  cookie: string | undefined;
}): PrelaunchDecision {
  const { key, pathname, param, cookie } = args;
  if (!key) return "pass";
  if (param === key) return "grant";
  if (cookie === key || prelaunchExempt(pathname)) return "pass";
  return "gate";
}
