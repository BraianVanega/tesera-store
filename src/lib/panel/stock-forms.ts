import { z } from "zod";

/**
 * Formularios de Stock local (docs/08). Puros: los usa la server action antes de tocar la base.
 * - "Entrada" (IN): llegó mercadería. Cantidad > 0 y costo neto por unidad (solo OWNER lo ve).
 * - "Contar" (ADJUST): Eric contó y hay otra cantidad. Siempre con nota (docs/03).
 */

export type StockFilters = { q: string; ver: "con" | "todos" };

const filtersSchema = z.object({
  q: z.string().trim().max(80).catch(""),
  ver: z.enum(["con", "todos"]).catch("con"),
});

export function parseStockFilters(sp: Record<string, string | string[] | undefined>): StockFilters {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return filtersSchema.parse({ q: one(sp.q) ?? "", ver: one(sp.ver) ?? "con" });
}

const intField = z.coerce.number().int("Usá números enteros.");

export const stockMoveSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("in"),
    productId: z.string().min(1).max(40),
    quantity: intField.min(1, "Poné cuántas unidades entraron.").max(999),
    unitCost: intField.min(0, "El costo no puede ser negativo.").max(10_000_000).optional(),
    note: z.string().trim().max(200).optional(),
  }),
  z.object({
    kind: z.literal("count"),
    productId: z.string().min(1).max(40),
    count: intField.min(0, "La cantidad no puede ser negativa.").max(9_999),
    note: z.string().trim().min(3, "Contá por qué cambia (ej. «conteo», «se rompió»).").max(200),
  }),
]);

export type StockMove = z.infer<typeof stockMoveSchema>;

/** Lee el formulario. Un costo vacío es "sin costo"; el resto lo decide Zod. */
export function readStockMove(form: FormData) {
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
  };
  return stockMoveSchema.safeParse({
    kind: get("kind"),
    productId: get("productId"),
    quantity: get("quantity"),
    unitCost: get("unitCost")?.replace(/\./g, ""),
    count: get("count"),
    note: get("note"),
  });
}

/** Primer mensaje de error legible de un parse fallido. */
export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message.startsWith("Invalid") || !error.issues[0]
    ? "Revisá los datos."
    : error.issues[0].message;
}
