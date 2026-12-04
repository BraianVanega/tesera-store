import { describe, expect, it } from "vitest";
import { prelaunchDecision, prelaunchExempt } from "./prelaunch";

const base = { key: "llave-secreta", pathname: "/", param: null, cookie: undefined };

describe("modo pre-lanzamiento", () => {
  it("sin llave cargada, la tienda está abierta", () => {
    expect(prelaunchDecision({ ...base, key: undefined })).toBe("pass");
    expect(prelaunchDecision({ ...base, key: "" })).toBe("pass");
  });

  it("con llave: sin cookie se cierra; con la cookie o el link de acceso se entra", () => {
    expect(prelaunchDecision(base)).toBe("gate");
    expect(prelaunchDecision({ ...base, pathname: "/checkout" })).toBe("gate");
    expect(prelaunchDecision({ ...base, cookie: "otra" })).toBe("gate");
    expect(prelaunchDecision({ ...base, param: "mal" })).toBe("gate");
    expect(prelaunchDecision({ ...base, cookie: "llave-secreta" })).toBe("pass");
    expect(prelaunchDecision({ ...base, param: "llave-secreta" })).toBe("grant");
  });

  it("panel, webhooks, crons, login y assets nunca se cierran", () => {
    for (const p of [
      "/muy-pronto",
      "/panel",
      "/panel/hoy",
      "/api/webhooks/mercadopago",
      "/api/cron/sm-sync-full",
      "/api/auth/callback/google",
      "/_next/static/chunks/a.js",
      "/opengraph-image.png",
      "/robots.txt",
      "/favicon.ico",
    ]) {
      expect(prelaunchExempt(p)).toBe(true);
      expect(prelaunchDecision({ ...base, pathname: p })).toBe("pass");
    }
    for (const p of [
      "/",
      "/sex-shop",
      "/producto/x",
      "/carrito",
      "/pedido/TS-1",
      "/amigos",
      "/panelx",
    ]) {
      expect(prelaunchExempt(p)).toBe(false);
    }
  });
});
