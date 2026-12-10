/**
 * Analytics sin cookies (Vercel Web Analytics y Speed Insights). Vercel ya es quien sirve el sitio:
 * no se suma un tercero. Aun así (docs/07): nunca se mide carrito, checkout, pedido, cuenta, panel ni la
 * página de pre-lanzamiento, y la URL viaja sin query ni hash (ahí van la llave de acceso, el CP
 * o filtros). Puro: lo usa `src/components/analytics.tsx`.
 */

const PRIVATE_PREFIXES = [
  "/carrito",
  "/checkout",
  "/pedido",
  "/cuenta",
  "/panel",
  "/api",
  "/muy-pronto",
];

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** URL que se manda a analytics, o null para no mandar nada. */
export function analyticsUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (isPrivatePath(u.pathname)) return null;
  return `${u.origin}${u.pathname}`;
}

export function sanitizeEvent<E extends { url: string }>(event: E): E | null {
  const url = analyticsUrl(event.url);
  return url ? { ...event, url } : null;
}
