/**
 * URL pública de una foto de producto: ruta propia y neutra (`/img/<id>`), que trae la foto de su
 * origen y la cachea en el CDN (src/app/img/[id]/route.ts). Así la página no expone al proveedor
 * ni depende de un storage propio (Vercel Blob se pausó el 10/12 por el límite del plan gratis).
 */
export function imageSrc(image: { id: string }): string {
  return `/img/${image.id}`;
}

/** Hosts desde los que la ruta /img acepta traer fotos (evita que sirva cualquier URL). */
const ALLOWED_HOSTS = [
  /^www\.sexshopmayorista\.com$/,
  /^[a-z0-9]+\.public\.blob\.vercel-storage\.com$/,
];

type StoredImage = { url: string; sourceUrl: string | null };

function allowed(candidate: string | null): string | null {
  if (!candidate) return null;
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return null;
  }
  return u.protocol === "https:" && ALLOWED_HOSTS.some((h) => h.test(u.hostname)) ? u.href : null;
}

/** Origen de la foto: la URL del proveedor si la tenemos; si no, la de nuestro storage. */
export function imageOrigin(image: StoredImage): string | null {
  return allowed(image.sourceUrl) ?? allowed(image.url);
}

/** Cuántos orígenes prueba la ruta /img antes de rendirse (cada uno con su timeout). */
export const MAX_IMAGE_TRIES = 4;

/**
 * Orígenes a probar para una foto (Brai, 13/12): primero los suyos (proveedor y después nuestro
 * storage); si fallan, los de las otras fotos del mismo producto, en su orden. Así una foto rota
 * en el proveedor nunca deja la tarjeta vacía. `fallback` marca los que son de otra foto.
 */
export function imageOrigins(
  target: StoredImage & { id: string },
  siblings: (StoredImage & { id: string })[],
): { origin: string; fallback: boolean }[] {
  const out: { origin: string; fallback: boolean }[] = [];
  const add = (img: StoredImage, fallback: boolean) => {
    for (const c of [allowed(img.sourceUrl), allowed(img.url)]) {
      if (c && !out.some((o) => o.origin === c)) out.push({ origin: c, fallback });
    }
  };
  add(target, false);
  for (const s of siblings) if (s.id !== target.id) add(s, true);
  return out.slice(0, MAX_IMAGE_TRIES);
}
