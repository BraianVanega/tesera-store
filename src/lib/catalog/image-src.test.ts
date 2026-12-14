import { describe, expect, it } from "vitest";
import { imageOrigin, imageOrigins, imageSrc, MAX_IMAGE_TRIES } from "./image-src";

describe("fotos de producto", () => {
  it("ruta neutra por id", () => {
    expect(imageSrc({ id: "cm123" })).toBe("/img/cm123");
  });

  it("origen: primero la URL del proveedor, después la nuestra", () => {
    const sm = "https://www.sexshopmayorista.com/pi/1400x1400_Webp/x.webp";
    const blob = "https://abc123.public.blob.vercel-storage.com/p/x.webp";
    expect(imageOrigin({ url: blob, sourceUrl: sm })).toBe(sm);
    expect(imageOrigin({ url: blob, sourceUrl: null })).toBe(blob);
  });

  it("no trae de hosts ajenos, sin https ni URLs rotas", () => {
    expect(imageOrigin({ url: "https://evil.example/x.webp", sourceUrl: null })).toBeNull();
    expect(
      imageOrigin({ url: "http://www.sexshopmayorista.com/x.webp", sourceUrl: null }),
    ).toBeNull();
    expect(imageOrigin({ url: "no es url", sourceUrl: "tampoco" })).toBeNull();
  });

  it("respaldo: si la foto falla, las otras del mismo producto en orden", () => {
    const sm = (n: string) => `https://www.sexshopmayorista.com/pi/${n}.webp`;
    const blob = (n: string) => `https://abc123.public.blob.vercel-storage.com/p/${n}.webp`;
    const a = { id: "a", url: blob("a"), sourceUrl: sm("a") };
    const b = { id: "b", url: "https://evil.example/b.webp", sourceUrl: sm("b") };
    const c = { id: "c", url: blob("c"), sourceUrl: sm("a") }; // mismo origen que a: no se repite
    expect(imageOrigins(a, [a, b, c])).toEqual([
      { origin: sm("a"), fallback: false },
      { origin: blob("a"), fallback: false },
      { origin: sm("b"), fallback: true },
      { origin: blob("c"), fallback: true },
    ]);
    const many = Array.from({ length: 6 }, (_, i) => ({
      id: `x${i}`,
      url: blob(`x${i}`),
      sourceUrl: null,
    }));
    expect(imageOrigins(many[0]!, many)).toHaveLength(MAX_IMAGE_TRIES);
    expect(imageOrigins({ id: "z", url: "no", sourceUrl: null }, [])).toEqual([]);
  });
});
