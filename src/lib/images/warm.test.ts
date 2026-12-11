import { describe, expect, it } from "vitest";
import { IMAGE_DEVICE_SIZES, IMAGE_SIZES } from "./sizes";
import { optimizedImageUrl, warmImages, warmImageUrls } from "./warm";

describe("precalentado de fotos", () => {
  it("arma la URL del optimizador como next/image", () => {
    expect(optimizedImageUrl("https://tesera.com.ar/", "/img/abc", 640)).toBe(
      "https://tesera.com.ar/_next/image?url=%2Fimg%2Fabc&w=640&q=75",
    );
  });

  it("solo la foto principal de cada producto, sin repetir, en cada ancho", () => {
    const urls = warmImageUrls(
      "https://t.ar",
      [
        { images: [{ url: "/img/a" }, { url: "/img/a2" }] },
        { images: [] },
        { images: [{ url: "/img/a" }] },
        { images: [{ url: "/img/combo/c/v1" }] },
      ],
      [640, 828],
    );
    expect(urls).toEqual([
      "https://t.ar/_next/image?url=%2Fimg%2Fa&w=640&q=75",
      "https://t.ar/_next/image?url=%2Fimg%2Fa&w=828&q=75",
      "https://t.ar/_next/image?url=%2Fimg%2Fcombo%2Fc%2Fv1&w=640&q=75",
      "https://t.ar/_next/image?url=%2Fimg%2Fcombo%2Fc%2Fv1&w=828&q=75",
    ]);
  });

  it("los anchos de tarjeta existen en la config del optimizador", () => {
    expect(IMAGE_DEVICE_SIZES).toEqual(expect.arrayContaining([640, 828, 1200]));
    expect(IMAGE_SIZES.every((s) => s < IMAGE_DEVICE_SIZES[0]!)).toBe(true);
  });

  it("pide de a varias, cuenta errores y no se corta", async () => {
    let active = 0;
    let peak = 0;
    const seen: string[] = [];
    let t = 0;
    const r = await warmImages(
      ["a", "b", "c", "d", "e"],
      async (u) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((res) => setTimeout(res, 1));
        active--;
        seen.push(u);
        if (u === "c") throw new Error("timeout");
        return u !== "d";
      },
      { concurrency: 2, now: () => (t += 100) },
    );
    expect(r).toEqual({ requested: 5, ok: 3, failed: 2, ms: 100 });
    expect(peak).toBe(2);
    expect(seen.sort()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("sin URLs no hace nada", async () => {
    const r = await warmImages([], async () => true, { concurrency: 4 });
    expect(r).toMatchObject({ requested: 0, ok: 0, failed: 0 });
  });
});
