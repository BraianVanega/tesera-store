import { z } from "zod";
import { intField, pesosText, soldAtField } from "./stock-forms";

/**
 * Formulario de venta manual del stock propio (Ventas, solo OWNER; Brai, 23/12). Puro.
 * Una venta tiene uno o más productos, un cliente (consumidor final, uno de la lista o uno nuevo)
 * y, si se cobró, el envío. El nombre y el teléfono del cliente nunca van a logs ni auditoría.
 */

const lineSchema = z.object({
  productId: z.string().min(1).max(40),
  quantity: intField.min(1, "Poné cuántas unidades vendiste.").max(999),
  unitPrice: intField.min(1, "Poné cuánto cobraste por unidad.").max(10_000_000),
});

const clientSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cf") }),
  z.object({ kind: z.literal("existing"), id: z.string().min(1).max(40) }),
  z.object({
    kind: z.literal("new"),
    name: z
      .string("Poné el nombre o apodo del cliente.")
      .trim()
      .min(2, "Poné el nombre o apodo del cliente.")
      .max(60, "El nombre es muy largo."),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d\s-]{6,20}$/, "Revisá el teléfono: solo números.")
      .optional(),
  }),
]);

export const manualSaleSchema = z.object({
  lines: z
    .array(lineSchema)
    .min(1, "Agregá al menos un producto.")
    .max(30, "Son demasiados productos para una venta.")
    .refine(
      (ls) => new Set(ls.map((l) => l.productId)).size === ls.length,
      "Hay un producto repetido: sumá las unidades en una sola fila.",
    ),
  client: clientSchema,
  shipping: intField.min(0, "El envío no puede ser negativo.").max(1_000_000).default(0),
  note: z.string().trim().max(200).optional(),
  soldAt: soldAtField.optional(),
});

export type ManualSaleInput = z.infer<typeof manualSaleSchema>;

/**
 * Lee el formulario. Las filas de productos llegan como campos repetidos (`productId`, `quantity`,
 * `unitPrice`, en orden); una fila sin producto elegido se ignora.
 */
export function readManualSaleForm(form: FormData) {
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
  };
  const all = (k: string) => form.getAll(k).map((v) => (typeof v === "string" ? v.trim() : ""));
  const qty = all("quantity");
  const price = all("unitPrice");
  const lines = all("productId")
    .map((productId, i) => ({
      productId,
      quantity: qty[i] || undefined,
      unitPrice: pesosText(price[i] || undefined),
    }))
    .filter((l) => l.productId !== "");
  const c = text("client") ?? "cf";
  const client =
    c === "cf"
      ? { kind: "cf" }
      : c === "new"
        ? { kind: "new", name: text("clientName"), phone: text("clientPhone") }
        : { kind: "existing", id: c };
  return manualSaleSchema.safeParse({
    lines,
    client,
    shipping: pesosText(text("shipping")),
    note: text("note"),
    soldAt: text("soldAt"),
  });
}
