import { describe, expect, it } from "vitest";
import { firstError } from "./stock-forms";
import { expenseLabel, readCostAction, todayInput } from "./costs-forms";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("costos · formularios", () => {
  it("gasto: monto con $ y puntos, fecha a mediodía de Argentina, fijo o suelto", () => {
    const r = readCostAction(
      fd({
        intent: "add",
        category: "FEE_SM",
        amount: "$ 50.000",
        date: "2026-12-01",
        recurring: "on",
      }),
    );
    expect(r.success && r.data).toEqual({
      intent: "add",
      category: "FEE_SM",
      amount: 50_000,
      date: new Date("2026-12-01T15:00:00Z"),
      recurring: true,
    });
    const one = readCostAction(
      fd({ intent: "add", category: "OTRO", amount: "1500", date: "2026-12-03", note: "cinta" }),
    );
    expect(one.success && one.data).toMatchObject({ recurring: false, note: "cinta" });
  });

  it("errores legibles", () => {
    const msg = (o: Record<string, string>) => {
      const r = readCostAction(fd(o));
      return r.success ? null : firstError(r.error);
    };
    const base = { intent: "add", category: "OTRO", date: "2026-12-03" };
    expect(msg(base)).not.toBe(null); // sin monto
    expect(msg({ ...base, amount: "0" })).toBe("Poné el monto.");
    expect(msg({ ...base, amount: "10,5" })).toBe("Revisá los datos.");
    expect(msg({ ...base, amount: "1.5" })).toBe(null); // el punto es de miles: 15
    expect(msg({ ...base, category: "X", amount: "100" })).toBe("Elegí el tipo de gasto.");
    expect(msg({ ...base, amount: "100", date: "ayer" })).toBe("Elegí una fecha.");
    expect(msg({ ...base, amount: "100", date: "2026-13-45" })).toBe("Elegí una fecha.");
  });

  it("baja, borrado y flete", () => {
    expect(readCostAction(fd({ intent: "end", id: "e1" })).success).toBe(true);
    expect(readCostAction(fd({ intent: "delete", id: "e1" })).success).toBe(true);
    const f = readCostAction(fd({ intent: "freight", restockId: "r1", amount: "20.000" }));
    expect(f.success && f.data).toEqual({ intent: "freight", restockId: "r1", amount: 20_000 });
    expect(readCostAction(fd({ intent: "freight", restockId: "r1", amount: "0" })).success).toBe(
      true,
    ); // flete 0: vuelve al costo neto
  });

  it("textos", () => {
    expect(expenseLabel({ category: "FLETE", note: null })).toBe("Flete");
    expect(expenseLabel({ category: "OTRO", note: "cinta" })).toBe("Otro · cinta");
    expect(todayInput(new Date("2026-12-04T02:00:00Z"))).toBe("2026-12-03");
  });
});
