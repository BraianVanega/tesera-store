import sharp from "sharp";
import {
  ART,
  comboIcons,
  comboSvgLayers,
  comboTiles,
  partsOrder,
  photoBox,
} from "@/lib/catalog/combo-art";
import { imageOrigin } from "@/lib/catalog/image-src";
import { db } from "@/lib/db";

/**
 * Imagen de un combo: fotos de sus partes (el juguete principal grande) sobre un tono de la paleta, con
 * íconos del nombre (`combo-art.ts`). La URL lleva una versión (`[v]`), así que se cachea un año.
 * Si falla alguna foto no se cachea: el próximo pedido lo vuelve a intentar.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; v: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return new Response(null, { status: 404 });
  const combo = await db().product.findUnique({
    where: { id },
    select: {
      slug: true,
      name: true,
      components: {
        select: {
          product: {
            select: {
              price: true,
              category: true,
              images: { orderBy: { position: "asc" }, take: 1, select: { url: true, sourceUrl: true } },
            },
          },
        },
      },
    },
  });
  const parts = partsOrder(
    (combo?.components ?? []).map((c) => c.product).filter((p) => p.images.length),
  ).slice(0, 4);
  if (!combo || parts.length === 0) return new Response(null, { status: 404 });

  const tiles = comboTiles(parts.length);
  try {
    const photos = await Promise.all(
      parts.map(async (p, i) => {
        const origin = imageOrigin(p.images[0]);
        if (!origin) throw new Error("origen no permitido");
        const res = await fetch(origin, { signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const box = photoBox(tiles[i]);
        const input = await sharp(Buffer.from(await res.arrayBuffer()))
          .resize(box.w, box.h, { fit: "contain", background: "#ffffff" })
          .flatten({ background: "#ffffff" })
          .toBuffer();
        return { input, left: box.x, top: box.y };
      }),
    );
    const layers = comboSvgLayers(combo.slug, tiles, comboIcons(combo.name));
    const body = await sharp(Buffer.from(layers.background))
      .resize(ART.width, ART.height)
      .composite([...photos, { input: Buffer.from(layers.overlay), left: 0, top: 0 }])
      .webp({ quality: 82 })
      .toBuffer();
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      },
    });
  } catch {
    return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
