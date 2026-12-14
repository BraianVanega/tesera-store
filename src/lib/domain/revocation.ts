import { z } from "zod";

/**
 * Botón de arrepentimiento (Res. 424/2020): la persona identifica su compra con el código del
 * pedido y el email o el teléfono que usó al comprar. Sin cuenta ni otro trámite.
 */

/** Código de trámite que se le da en el momento: uno por pedido (`TS-7K3QX9` → `ARR-7K3QX9`). */
export function revocationCode(orderCode: string): string {
  return `ARR-${orderCode.replace(/^TS-/, "")}`;
}

const digits = (s: string) => s.replace(/\D/g, "");

/**
 * ¿El dato coincide con el del pedido? Email: igual sin mayúsculas. Teléfono: los últimos 7
 * dígitos, el número local (con 0, 15 o +54 9 delante se escribe distinto). Va siempre junto al
 * código del pedido, así que alcanza.
 */
export function contactMatches(
  contact: string,
  order: { customerEmail: string | null; customerPhone: string | null },
): boolean {
  const c = contact.trim().toLowerCase();
  if (c.includes("@")) return order.customerEmail?.toLowerCase() === c;
  const d = digits(c);
  if (d.length < 7 || !order.customerPhone) return false;
  return d.slice(-7) === digits(order.customerPhone).slice(-7);
}

export const revocationFormSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .transform((s) => (s.startsWith("TS-") ? s : `TS-${s}`))
    .pipe(z.string().regex(/^TS-[2-9A-HJKMNP-Z]{6}$/, "Revisá el código: es como TS-7K3QX9.")),
  contact: z.string().trim().min(5, "Escribí el email o el teléfono de la compra.").max(120),
  reason: z
    .string()
    .trim()
    .max(500)
    .transform((s) => s || undefined)
    .optional(),
});

export type RevocationForm = z.infer<typeof revocationFormSchema>;

export function parseRevocationForm(
  form: FormData,
): { ok: true; data: RevocationForm } | { ok: false; error: string } {
  const r = revocationFormSchema.safeParse({
    code: form.get("code") ?? "",
    contact: form.get("contact") ?? "",
    reason: form.get("reason") ?? "",
  });
  return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues[0]!.message };
}
