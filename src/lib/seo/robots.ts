import type { MetadataRoute } from "next";

/**
 * Reglas de robots.txt (docs/09). Puro: lo usa `src/app/robots.ts`.
 * - Rutas sensibles fuera de todo buscador (además llevan noindex, docs/07).
 * - Bots que buscan y citan (ChatGPT Search, Perplexity, Claude, Google, Bing): permitidos, por el
 *   GEO. Solo se bloquean los que juntan contenido para entrenar modelos (Brai, 08/12).
 * - Pre-lanzamiento: nada se indexa.
 */
export const PRIVATE_PATHS = [
  "/carrito",
  "/checkout",
  "/pedido",
  "/cuenta",
  "/panel",
  "/api",
  "/muy-pronto",
];

export const TRAINING_BOTS = [
  "GPTBot",
  "ClaudeBot",
  "CCBot",
  "Bytespider",
  "meta-externalagent",
  "Applebot-Extended",
];

export function robotsRules(site: string, prelaunch: boolean): MetadataRoute.Robots {
  if (prelaunch) return { rules: [{ userAgent: "*", disallow: "/" }], host: site };
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: TRAINING_BOTS, disallow: "/" },
    ],
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
