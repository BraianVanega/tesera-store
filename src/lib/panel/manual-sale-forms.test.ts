import { describe, expect, it } from "vitest";
import { readManualSaleForm } from "./manual-sale-forms";
import { firstError } from "./stock-forms";

/** Arma un FormData; los arrays son campos repetidos. */
const fd = (o: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) {
    for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  }
  return f;
};

const error = (o: Record<string, string | string[]>) => {
  const r = readManualSaleForm(fd(o));
  if (r.success) throw new Error("esperaba un error");
  return firstError(r.error);
};

describe("venta manual · formulario", () => {
  it("varios productos a consumidor final, con precios en pesos y filas vacías ignoradas", () => {
    const r = readManualSaleForm(
      fd({
        productId: ["a", "b", ""],
        quantity: ["2", "1", "1"],
        unitPrice: ["$ 39.000", "12000", ""],
        client: "cf",
      }),
    );
    expect(r.success && r.data).toEqual({
      lines: [
        { productId: "a", quantity: 2, unitPrice: 39_000 },
        { productId: "b", quantity: 1, unitPrice: 12_000 },
      ],
      client: { kind: "cf" },
      shipping: 0,
    });
  });

  it("sin cliente elegido es consumidor final; envío, fecha y nota", () => {
    const r = readManualSaleForm(
      fd({
        productId: "a",
        quantity: "1",
        unitPrice: "9000",
        shipping: "3.500",
        soldAt: "2026-12-20",
        note: " regalo ",
      }),
    );
    expect(r.success && r.data).toEqual({
      lines: [{ productId: "a", quantity: 1, unitPrice: 9_000 }],
      client: { kind: "cf" },
      shipping: 3_500,
      note: "regalo",
      soldAt: new Date("2026-12-20T15:00:00.000Z"),
    });
  });

  it("cliente de la lista o nuevo (teléfono opcional)", () => {
    const base = { productId: "a", quantity: "1", unitPrice: "9000" };
    const existing = readManualSaleForm(fd({ ...base, client: "c1" }));
    expect(existing.success && existing.data.client).toEqual({ kind: "existing", id: "c1" });
    const fresh = readManualSaleForm(
      fd({ ...base, client: "new", clientName: " Marta – MdP ", clientPhone: "+54 223 555-1234" }),
    );
    expect(fresh.success && fresh.data.client).toEqual({
      kind: "new",
      name: "Marta – MdP",
      phone: "+54 223 555-1234",
    });
    const noPhone = readManualSaleForm(fd({ ...base, client: "new", clientName: "Ana" }));
    expect(noPhone.success && noPhone.data.client).toEqual({ kind: "new", name: "Ana" });
  });

  it("errores legibles", () => {
    expect(error({ client: "cf" })).toBe("Agregá al menos un producto.");
    expect(error({ productId: ["a", "a"], quantity: ["1", "1"], unitPrice: ["1", "1"] })).toBe(
      "Hay un producto repetido: sumá las unidades en una sola fila.",
    );
    expect(error({ productId: "a", quantity: "0", unitPrice: "1" })).toBe(
      "Poné cuántas unidades vendiste.",
    );
    expect(error({ productId: "a", quantity: "1" })).toBe("Revisá los datos.");
    expect(error({ productId: "a", quantity: "1", unitPrice: "1", client: "new" })).toBe(
      "Poné el nombre o apodo del cliente.",
    );
    expect(
      error({ productId: "a", quantity: "1", unitPrice: "1", client: "new", clientName: "A" }),
    ).toBe("Poné el nombre o apodo del cliente.");
    expect(
      error({
        productId: "a",
        quantity: "1",
        unitPrice: "1",
        client: "new",
        clientName: "Ana",
        clientPhone: "llamame",
      }),
    ).toBe("Revisá el teléfono: solo números.");
    expect(error({ productId: "a", quantity: "1", unitPrice: "1", shipping: "-5" })).toBe(
      "El envío no puede ser negativo.",
    );
    expect(error({ productId: Array.from({ length: 31 }, (_, i) => `p${i}`), quantity: "1" })).toBe(
      "Son demasiados productos para una venta.",
    );
  });

  it("un archivo en lugar de texto cuenta como fila vacía", () => {
    const f = fd({ productId: "a", quantity: ["1", "1"], unitPrice: ["9000", "1"] });
    f.append("productId", new Blob(["x"]));
    const r = readManualSaleForm(f);
    expect(r.success && r.data.lines).toEqual([{ productId: "a", quantity: 1, unitPrice: 9_000 }]);
  });
});
