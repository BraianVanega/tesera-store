import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkNp, npUnitCost, parseArMoney, parseNp, type NpItem } from "./np-parse";

const fixture = JSON.parse(
  readFileSync(new URL("../../../tests/fixtures/np-100073003.items.json", import.meta.url), "utf8"),
) as { pages: NpItem[][] };

describe("Nota de Pedido de SM", () => {
  it("lee la NP real 100073003: 29 líneas que cierran con el Neto", () => {
    const r = parseNp(fixture.pages);
    if (!r.ok) throw new Error(r.error);
    expect(r.warnings).toEqual([]);
    expect(r.doc).toMatchObject({
      supplierRef: "100073003",
      issuedAt: "2026-12-11",
      paymentTerms: "CUENTA CORRIENTE 4 DIAS",
      net: 269_088.72,
      total: 269_088.72,
    });
    expect(r.doc.lines).toHaveLength(29);
    expect(r.doc.lines.reduce((a, l) => a + l.qty, 0)).toBe(47);
    expect(r.doc.lines[0]).toEqual({
      code: "XXX01",
      description: "ACEITE ÓLEO ORGÁSMICO ESTIMULANTE XXX FOR HER - 15",
      qty: 1,
      listPrice: 18_087,
      internalTax: 0,
      discountPct: 53,
      lineTotal: 8_500.89,
    });
    const byCode = new Map(r.doc.lines.map((l) => [l.code, l]));
    // Código partido en dos renglones y con espacio después del guion.
    expect(byCode.get("PR-GELPHOT50G1")?.description).toBe("PRIME GEL HOT PLEASURE 50 GRA");
    expect(byCode.get("ST-VAL250")?.description).toBe(
      "GEL LUBRICANTE ÍNTIMO CON ÁCIDO HIALURÓNICO Y ARGÁ",
    );
    // Unitario e I.I. pegados en un solo texto.
    expect(byCode.get("CTL-08078")).toMatchObject({ listPrice: 110_791, lineTotal: 18_834.47 });
    expect(byCode.get("LUB02")).toMatchObject({ qty: 5, discountPct: 56 });
  });

  it("costo por unidad = total de la línea / cantidad", () => {
    expect(npUnitCost({ lineTotal: 23_985.51, qty: 3 })).toBe(7_995.17);
    expect(npUnitCost({ lineTotal: 6_421.14, qty: 1 })).toBe(6_421.14);
  });

  it("números en formato argentino", () => {
    expect(parseArMoney("$18.087,00")).toBe(18_087);
    expect(parseArMoney("$269. 088, 72")).toBe(269_088.72);
    expect(parseArMoney("53,00%")).toBe(53);
    expect(parseArMoney("12")).toBe(12);
    expect(parseArMoney("hola")).toBeNull();
  });

  it("avisa si una línea o la suma no cierran", () => {
    const doc = {
      supplierRef: "1",
      issuedAt: null,
      paymentTerms: null,
      net: 1_000,
      total: 1_000,
      lines: [
        {
          code: "",
          description: "",
          qty: 1,
          listPrice: 2_000,
          internalTax: 0,
          discountPct: 50,
          lineTotal: 999,
        },
      ],
    };
    expect(checkNp(doc)).toEqual([
      "Una línea no tiene código (sin descripción).",
      ": el total de la línea no cierra con la cuenta.",
      "La suma de las líneas no da el Neto de la Nota de Pedido.",
    ]);
  });

  it("rechaza lo que no es una NP o no se puede leer", () => {
    expect(parseNp([[{ str: "Factura", x: 0, y: 0 }]])).toEqual({
      ok: false,
      error: "No parece una Nota de Pedido de SM.",
    });
    const head = [
      { str: "N P :", x: 349, y: 583 },
      { str: "1 0 0 0 7 3 0 0 3", x: 368, y: 583 },
    ];
    expect(parseNp([head])).toMatchObject({ ok: false, error: expect.stringMatching(/tabla/) });
    const table = [
      ...head,
      { str: "Código", x: 34, y: 424 },
      { str: "Descripción", x: 91, y: 424 },
      { str: "Cant idad P.Unit ario", x: 272, y: 424 },
    ];
    expect(parseNp([table])).toMatchObject({ ok: false, error: expect.stringMatching(/líneas/) });
    const noNet = [
      ...table,
      { str: "A1", x: 34, y: 400 },
      { str: "1 $100,00 $0,00 50,00% $50,00", x: 272, y: 400 },
    ];
    expect(parseNp([noNet])).toMatchObject({ ok: false, error: expect.stringMatching(/Neto/) });
  });

  it("NP sin número, línea sin código y forma de pago vacía", () => {
    expect(parseNp([[{ str: "N P :", x: 349, y: 583 }]])).toMatchObject({ ok: false });
    const r = parseNp([
      [
        { str: "N P :", x: 349, y: 583 },
        { str: "123456", x: 368, y: 583 },
        { str: "Código", x: 34, y: 424 },
        { str: "Descripción", x: 91, y: 424 },
        { str: "Cantidad", x: 272, y: 424 },
        { str: "UNO", x: 91, y: 400 },
        { str: "1 $100,00 $0,00 50,00% $50,00", x: 272, y: 400 },
        { str: "Neto:", x: 33, y: 69 },
        { str: "$50,00", x: 56, y: 69 },
        { str: "Forma de pago:", x: 41, y: 43 },
      ],
    ]);
    expect(r).toMatchObject({
      ok: true,
      doc: { paymentTerms: null },
      warnings: ["Una línea no tiene código (UNO)."],
    });
  });

  it("líneas que siguen en la página 2; sin fecha ni forma de pago", () => {
    const p1 = [
      { str: "N P :", x: 349, y: 583 },
      { str: "1 0 0 0 7 3 0 0 3", x: 368, y: 583 },
      { str: "Código", x: 34, y: 424 },
      { str: "Descripción", x: 91, y: 424 },
      { str: "Cantidad", x: 272, y: 424 },
      { str: "A1", x: 34, y: 400 },
      { str: "UNO", x: 91, y: 400 },
      { str: "1 $100,00 $0,00 50,00% $50,00", x: 272, y: 400 },
      { str: "basura", x: 272, y: 300 },
    ];
    const p2 = [
      { str: "B- 2", x: 34, y: 500 },
      { str: "DOS", x: 91, y: 500 },
      { str: "2", x: 272, y: 500 },
      { str: "$10,00", x: 305, y: 500 },
      { str: "$0,00", x: 344, y: 500 },
      { str: "0,00% $20,00", x: 374, y: 500 },
      { str: "Neto:", x: 33, y: 69 },
      { str: "$70,00", x: 56, y: 69 },
    ];
    const r = parseNp([p1, [{ str: "C3", x: 34, y: 500 }], p2, [{ str: "D4", x: 34, y: 500 }]]);
    expect(r).toMatchObject({
      ok: true,
      warnings: [],
      doc: { issuedAt: null, paymentTerms: null, net: 70, total: 70 },
    });
    if (r.ok)
      expect(r.doc.lines.map((l) => [l.code, l.description])).toEqual([
        ["A1", "UNO"],
        ["B-2", "DOS"],
      ]);
  });
});
