import { imageOrigin } from "@/lib/catalog/image-src";
import { db } from "@/lib/db";

/**
 * Foto de producto por id: la trae de su origen (SM) y la devuelve con caché larga, así el CDN la
 * sirve sin volver a pedirla. La página nunca muestra la URL del proveedor.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return new Response(null, { status: 404 });
  const img = await db().productImage.findUnique({
    where: { id },
    select: { url: true, sourceUrl: true },
  });
  const origin = img && imageOrigin(img);
  if (!origin) return new Response(null, { status: 404 });
  let res: Response;
  try {
    res = await fetch(origin, { signal: AbortSignal.timeout(15_000) });
  } catch {
    return new Response(null, { status: 502 });
  }
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.startsWith("image/")) return new Response(null, { status: 502 });
  return new Response(res.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    },
  });
}
