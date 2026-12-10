import { describe, expect, it } from "vitest";
import { imageOrigin, imageSrc } from "./image-src";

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
});
