/**
 * Precalentado de fotos (docs/02 "Fotos"): pide la foto principal de cada producto a /img, así
 * queda en la caché del CDN y no hay que ir a buscarla a SM.
 */

/** URLs a precalentar: la primera foto de cada producto, sin repetir. */
export function warmImageUrls(site: string, products: { images: { url: string }[] }[]): string[] {
  const srcs = new Set(products.flatMap((p) => (p.images[0] ? [p.images[0].url] : [])));
  return [...srcs].map((src) => new URL(src, site).href);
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
