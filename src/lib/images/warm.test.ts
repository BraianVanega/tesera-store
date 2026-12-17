import { describe, expect, it } from "vitest";
import { warmImages, warmImageUrls } from "./warm";

describe("precalentado de fotos", () => {
  it("solo la foto principal de cada producto, sin repetir y directo de /img", () => {
    const urls = warmImageUrls("https://t.ar/", [
      { images: [{ url: "/img/a" }, { url: "/img/a2" }] },
      { images: [] },
      { images: [{ url: "/img/a" }] },
      { images: [{ url: "/img/combo/c/v1" }] },
    ]);
    expect(urls).toEqual(["https://t.ar/img/a", "https://t.ar/img/combo/c/v1"]);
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
