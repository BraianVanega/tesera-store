import { afterEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
vi.mock("@/lib/db", () => ({ db: () => ({ productImage: { findUnique } }) }));

const { GET } = await import("./route");

const sm = (n: string) => `https://www.sexshopmayorista.com/pi/${n}.webp`;
const call = (id: string) =>
  GET(new Request("https://x/img/" + id), { params: Promise.resolve({ id }) });
const image = () => new Response("img", { headers: { "content-type": "image/webp" } });

describe("/img/[id]", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    findUnique.mockReset();
  });

  const row = {
    id: "aaaaaaaaaaaa",
    url: "https://abc.public.blob.vercel-storage.com/p/a.webp",
    sourceUrl: sm("a"),
    product: {
      images: [
        {
          id: "aaaaaaaaaaaa",
          url: "https://abc.public.blob.vercel-storage.com/p/a.webp",
          sourceUrl: sm("a"),
        },
        { id: "bbbbbbbbbbbb", url: "https://evil.example/b", sourceUrl: sm("b") },
      ],
    },
  };

  it("sirve la foto con caché larga cuando el origen responde", async () => {
    findUnique.mockResolvedValue(row);
    const fetch = vi.fn(async () => image());
    vi.stubGlobal("fetch", fetch);
    const res = await call("aaaaaaaaaaaa");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("si la foto está rota en el origen, sirve otra del producto con caché corta", async () => {
    findUnique.mockResolvedValue(row);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.fn(async (u: string) =>
      u === sm("b")
        ? image()
        : u.includes("blob")
          ? Promise.reject(new Error("x"))
          : new Response("no", { status: 502 }),
    );
    vi.stubGlobal("fetch", fetch);
    const res = await call("aaaaaaaaaaaa");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([sm("a"), row.url, sm("b")]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("502 si ninguna responde; 404 si el id no existe o no tiene origen válido", async () => {
    findUnique.mockResolvedValue(row);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>", { headers: { "content-type": "text/html" } })),
    );
    expect((await call("aaaaaaaaaaaa")).status).toBe(502);
    findUnique.mockResolvedValue(null);
    expect((await call("aaaaaaaaaaaa")).status).toBe(404);
    findUnique.mockResolvedValue({ ...row, url: "x", sourceUrl: null, product: { images: [] } });
    expect((await call("aaaaaaaaaaaa")).status).toBe(404);
    expect((await call("../x")).status).toBe(404);
  });
});
