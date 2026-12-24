import { describe, expect, it } from "vitest";
import { z } from "zod";
import { firstError, parseStockFilters, readStockMove } from "./stock-forms";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("stock · formularios", () => {
  it("filtros con valores por defecto y basura", () => {
    expect(parseStockFilters({})).toEqual({ q: "", ver: "con" });
    expect(parseStockFilters({ q: [" gel ", "x"], ver: "todos" })).toEqual({
      q: "gel",
      ver: "todos",
    });
    expect(parseStockFilters({ ver: "cualquiera" })).toEqual({ q: "", ver: "con" });
  });

  it("entrada: cantidad, costo opcional con puntos de miles", () => {
    const r = readStockMove(fd({ kind: "in", productId: "p1", quantity: "3", unitCost: "4.500" }));
    expect(r.success && r.data).toEqual({
      kind: "in",
      productId: "p1",
      quantity: 3,
      unitCost: 4_500,
    });
    const noCost = readStockMove(fd({ kind: "in", productId: "p1", quantity: "1", unitCost: " " }));
    expect(noCost.success && noCost.data).toEqual({ kind: "in", productId: "p1", quantity: 1 });
    const zero = readStockMove(fd({ kind: "in", productId: "p1", quantity: "0" }));
    expect(!zero.success && firstError(zero.error)).toBe("Poné cuántas unidades entraron.");
  });

  it("conteo: exige motivo y no acepta negativos ni decimales", () => {
    const ok = readStockMove(fd({ kind: "count", productId: "p1", count: "0", note: "conteo" }));
    expect(ok.success && ok.data).toEqual({
      kind: "count",
      productId: "p1",
      count: 0,
      note: "conteo",
    });
    const noNote = readStockMove(fd({ kind: "count", productId: "p1", count: "2" }));
    expect(noNote.success).toBe(false);
    const short = readStockMove(fd({ kind: "count", productId: "p1", count: "2", note: "x" }));
    expect(!short.success && firstError(short.error)).toMatch(/^Contá por qué cambia/);
    const neg = readStockMove(fd({ kind: "count", productId: "p1", count: "-1", note: "conteo" }));
    expect(!neg.success && firstError(neg.error)).toBe("La cantidad no puede ser negativa.");
    const dec = readStockMove(fd({ kind: "count", productId: "p1", count: "1.5", note: "conteo" }));
    expect(!dec.success && firstError(dec.error)).toBe("Usá números enteros.");
  });

  it("venta manual: cantidad y precio cobrado (acepta $ y puntos), nota opcional", () => {
    const r = readStockMove(
      fd({ kind: "sale", productId: "p1", quantity: "2", unitPrice: "$ 12.900", note: " amiga " }),
    );
    expect(r.success && r.data).toEqual({
      kind: "sale",
      productId: "p1",
      quantity: 2,
      unitPrice: 12_900,
      note: "amiga",
    });
    const bad = readStockMove(fd({ kind: "sale", productId: "p1", quantity: "1", unitPrice: "0" }));
    expect(!bad.success && firstError(bad.error)).toBe("Poné cuánto cobraste por unidad.");
    const none = readStockMove(
      fd({ kind: "sale", productId: "p1", quantity: "0", unitPrice: "1" }),
    );
    expect(!none.success && firstError(none.error)).toBe("Poné cuántas unidades vendiste.");
  });
  it("venta manual con fecha: mediodía de Argentina; ni futura ni inválida", () => {
    const base = { kind: "sale", productId: "p1", quantity: "1", unitPrice: "39000" };
    const r = readStockMove(fd({ ...base, soldAt: "2026-12-20" }));
    expect(r.success && r.data).toMatchObject({
      soldAt: new Date("2026-12-20T15:00:00.000Z"),
    });
    const future = readStockMove(fd({ ...base, soldAt: "2999-01-01" }));
    expect(!future.success && firstError(future.error)).toBe("La fecha no puede ser futura.");
    const bad = readStockMove(fd({ ...base, soldAt: "20/12/2026" }));
    expect(!bad.success && firstError(bad.error)).toBe("Elegí la fecha de la venta.");
    const nan = readStockMove(fd({ ...base, soldAt: "2026-13-45" }));
    expect(!nan.success && firstError(nan.error)).toBe("Elegí la fecha de la venta.");
  });
  it("sin tipo o error genérico: «Revisá los datos.»", () => {
    const r = readStockMove(fd({ productId: "p1" }));
    expect(!r.success && firstError(r.error)).toBe("Revisá los datos.");
    expect(firstError(new z.ZodError([]))).toBe("Revisá los datos.");
  });
});
