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

/** Origen de la foto: la URL del proveedor si la tenemos; si no, la de nuestro storage. */
export function imageOrigin(image: { url: string; sourceUrl: string | null }): string | null {
  for (const candidate of [image.sourceUrl, image.url]) {
    if (!candidate) continue;
    let u: URL;
    try {
      u = new URL(candidate);
    } catch {
      continue;
    }
    if (u.protocol === "https:" && ALLOWED_HOSTS.some((h) => h.test(u.hostname))) return u.href;
  }
  return null;
}
