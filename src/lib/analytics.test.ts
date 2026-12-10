import { describe, expect, it } from "vitest";
import { analyticsUrl, isPrivatePath, sanitizeEvent } from "./analytics";

describe("analytics", () => {
  it("nunca mide páginas sensibles", () => {
    for (const p of [
      "/carrito",
      "/checkout",
      "/pedido/TS-ABC",
      "/cuenta/entrar",
      "/panel/hoy",
      "/muy-pronto",
      "/api/x",
    ]) {
      expect(isPrivatePath(p)).toBe(true);
    }
    expect(isPrivatePath("/carritos-de-compras")).toBe(false);
    expect(isPrivatePath("/producto/gel")).toBe(false);
  });

  it("saca query y hash (llave de acceso, CP, filtros)", () => {
    expect(analyticsUrl("https://tesera.com.ar/?acceso=secreta#x")).toBe("https://tesera.com.ar/");
    expect(analyticsUrl("https://tesera.com.ar/sex-shop?precio=hasta-20000")).toBe(
      "https://tesera.com.ar/sex-shop",
    );
    expect(analyticsUrl("https://tesera.com.ar/checkout?x=1")).toBeNull();
    expect(analyticsUrl("no es una url")).toBeNull();
  });

  it("filtra o limpia eventos", () => {
    expect(sanitizeEvent({ type: "pageview", url: "https://t.ar/blog?utm=1" })).toEqual({
      type: "pageview",
      url: "https://t.ar/blog",
    });
    expect(sanitizeEvent({ type: "pageview", url: "https://t.ar/pedido/TS-1" })).toBeNull();
  });
});
