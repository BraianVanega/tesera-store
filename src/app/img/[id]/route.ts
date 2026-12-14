import { imageOrigins } from "@/lib/catalog/image-src";
import { db } from "@/lib/db";

/**
 * Foto de producto por id: la trae de su origen (SM) y la devuelve con caché larga, así el CDN la
 * sirve sin volver a pedirla. La página nunca muestra la URL del proveedor. Si el origen falla,
 * sirve otra foto del mismo producto (`imageOrigins`), para que la tarjeta nunca quede vacía.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return new Response(null, { status: 404 });
  const img = await db().productImage.findUnique({
    where: { id },
    select: {
      id: true,
      url: true,
      sourceUrl: true,
      product: {
        select: {
          images: {
            orderBy: { position: "asc" },
            select: { id: true, url: true, sourceUrl: true },
          },
        },
      },
    },
  });
  if (!img) return new Response(null, { status: 404 });
  const candidates = imageOrigins(img, img.product.images);
  if (candidates.length === 0) return new Response(null, { status: 404 });
  for (const { origin, fallback } of candidates) {
    let res: Response;
    try {
      res = await fetch(origin, { signal: AbortSignal.timeout(8_000) });
    } catch {
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) {
      await res.body?.cancel().catch(() => {});
      continue;
    }
    if (fallback) console.warn(`[img] ${id}: origen roto, se sirve otra foto del producto`);
    return new Response(res.body, {
      headers: {
        "Content-Type": type,
        // Una foto de respaldo se cachea solo un día: si el proveedor arregla la original, vuelve.
        "Cache-Control": fallback
          ? "public, max-age=3600, s-maxage=86400"
          : "public, max-age=31536000, s-maxage=31536000, immutable",
      },
    });
  }
  return new Response(null, { status: 502 });
}
