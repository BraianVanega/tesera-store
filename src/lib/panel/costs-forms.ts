import { z } from "zod";

/** Formularios de Costos (panel, solo OWNER). Puros. */

export const EXPENSE_CATEGORIES = ["FEE_SM", "FLETE", "PUBLICIDAD", "PACKAGING", "OTRO"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_LABEL: Record<ExpenseCategory, string> = {
  FEE_SM: "Fee de SM (dropshipping)",
  FLETE: "Flete",
  PUBLICIDAD: "Publicidad",
  PACKAGING: "Packaging",
  OTRO: "Otro",
};

export function expenseLabel(e: { category: ExpenseCategory; note: string | null }): string {
  return e.note ? `${EXPENSE_LABEL[e.category]} · ${e.note}` : EXPENSE_LABEL[e.category];
}

/** "$ 20.000" o "20000" → 20000. */
const pesos = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[$\s.]/g, "") : v),
  z.coerce.number().int("Usá pesos enteros, sin centavos.").min(0).max(100_000_000),
);

/** "2026-12-03" → mediodía de Argentina de ese día (cae siempre en ese mes). */
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Elegí una fecha.")
  .transform((v) => new Date(`${v}T12:00:00-03:00`))
  .refine((d) => !Number.isNaN(d.getTime()), "Elegí una fecha.");

const id = z.string().min(1).max(40);

export const costActionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("add"),
    category: z.enum(EXPENSE_CATEGORIES, { message: "Elegí el tipo de gasto." }),
    amount: pesos.refine((n) => n > 0, "Poné el monto."),
    date: day,
    note: z.string().trim().max(120).optional(),
    recurring: z.boolean(),
  }),
  z.object({ intent: z.literal("end"), id }),
  z.object({ intent: z.literal("delete"), id }),
  z.object({ intent: z.literal("freight"), restockId: id, amount: pesos }),
]);

export type CostAction = z.infer<typeof costActionSchema>;

export function readCostAction(form: FormData) {
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
  };
  return costActionSchema.safeParse({
    intent: get("intent"),
    category: get("category"),
    amount: get("amount"),
    date: get("date"),
    note: get("note"),
    recurring: form.get("recurring") === "on",
    id: get("id"),
    restockId: get("restockId"),
  });
}

/** Fecha de hoy en Argentina para el valor por defecto de un <input type="date">. */
export function todayInput(now: Date): string {
  return new Date(now.getTime() - 3 * 60 * 60_000).toISOString().slice(0, 10);
}

/** Tope del PDF de la Nota de Pedido (las de SM pesan ~150 KB). */
export const NP_MAX_BYTES = 2_000_000;

/**
 * Cargar compra desde la Nota de Pedido de SM (docs/12): `preview` lee el PDF y muestra qué
 * entra; `confirm` lo vuelve a leer y lo carga. `force` confirma aunque la NP no cierre.
 */
export const restockFormSchema = z.object({
  intent: z.enum(["preview", "confirm"]),
  shipping: pesos.default(0),
  force: z.boolean(),
});

export function readRestockForm(form: FormData) {
  const v = (k: string) => {
    const x = form.get(k);
    return typeof x === "string" && x.trim() !== "" ? x.trim() : undefined;
  };
  return restockFormSchema.safeParse({
    intent: v("intent"),
    shipping: v("shipping"),
    force: form.get("force") === "on",
  });
}

/** El archivo subido es un PDF razonable (por tamaño y por su firma `%PDF`). */
export function pdfFileError(bytes: Uint8Array | null): string | null {
  if (!bytes || bytes.length === 0) return "Elegí el PDF de la Nota de Pedido.";
  if (bytes.length > NP_MAX_BYTES) return "El PDF es demasiado grande.";
  const head = String.fromCharCode(...bytes.slice(0, 5));
  return head === "%PDF-" ? null : "El archivo no es un PDF.";
}
