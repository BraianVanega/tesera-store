import { z } from "zod";

/**
 * Formularios de Stock propio (docs/08). Puros: los usa la server action antes de tocar la base.
 * - "Entrada" (IN): llegó mercadería. Cantidad > 0 y costo neto por unidad (solo OWNER lo ve).
 * - "Contar" (ADJUST): hay otra cantidad en mano. Siempre con nota (docs/03).
 * - "Venta" (SALE + ManualSale, solo OWNER): venta a mano fuera de la tienda (Brai, 08/12).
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

export const intField = z.coerce.number().int("Usá números enteros.");

/** Día de la venta (por defecto hoy): "2026-12-20" → mediodía de Argentina de ese día. */
export const soldAtField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Elegí la fecha de la venta.")
  .transform((v) => new Date(`${v}T12:00:00-03:00`))
  .refine((d) => !Number.isNaN(d.getTime()), "Elegí la fecha de la venta.")
  .refine((d) => d.getTime() <= Date.now() + 12 * 60 * 60_000, "La fecha no puede ser futura.");

/** "$ 39.000" → "39000". */
export const pesosText = (v: string | undefined) => v?.replace(/^\$\s*/, "").replace(/\./g, "");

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
  z.object({
    kind: z.literal("sale"),
    productId: z.string().min(1).max(40),
    quantity: intField.min(1, "Poné cuántas unidades vendiste.").max(999),
    unitPrice: intField.min(1, "Poné cuánto cobraste por unidad.").max(10_000_000),
    note: z.string().trim().max(200).optional(),
    soldAt: soldAtField.optional(),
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
    unitPrice: pesosText(get("unitPrice")),
    count: get("count"),
    note: get("note"),
    soldAt: get("soldAt"),
  });
}

/** Primer mensaje de error legible de un parse fallido. */
export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message.startsWith("Invalid") || !error.issues[0]
    ? "Revisá los datos."
    : error.issues[0].message;
}
