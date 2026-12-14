import { IMAGE_QUALITY } from "./sizes";

/**
 * Precalentado de fotos (docs/02 "Fotos"): pide al optimizador la foto principal de cada producto
 * en los anchos de tarjeta, así el primer cliente no espera a que se baje de SM y se achique.
 * Solo la principal: precalentar las ~900 fotos gastaría buena parte del cupo mensual de Vercel.
 */

/** URL del optimizador tal como la pide el navegador (next/image, misma calidad). */
export function optimizedImageUrl(site: string, src: string, width: number): string {
  return `${site.replace(/\/+$/, "")}/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=${IMAGE_QUALITY}`;
}

/** URLs a precalentar: la primera foto de cada producto (sin repetir) en cada ancho. */
export function warmImageUrls(
  site: string,
  products: { images: { url: string }[] }[],
  widths: readonly number[],
): string[] {
  const srcs = [...new Set(products.flatMap((p) => (p.images[0] ? [p.images[0].url] : [])))];
  return srcs.flatMap((src) => widths.map((w) => optimizedImageUrl(site, src, w)));
}

export type WarmResult = { requested: number; ok: number; failed: number; ms: number };

/**
 * Pide las URLs de a `concurrency` por vez. Un error en una no corta las demás: se cuenta y sigue.
 * `fetchOne` devuelve si la respuesta fue OK (el cuerpo se descarta).
 */
export async function warmImages(
  urls: string[],
  fetchOne: (url: string) => Promise<boolean>,
  { concurrency, now = Date.now }: { concurrency: number; now?: () => number },
): Promise<WarmResult> {
  const start = now();
  let next = 0;
  let ok = 0;
  let failed = 0;
  async function worker() {
    while (next < urls.length) {
      const url = urls[next++]!;
      if (await fetchOne(url).catch(() => false)) ok++;
      else failed++;
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker));
  return { requested: urls.length, ok, failed, ms: now() - start };
}
