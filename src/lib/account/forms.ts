import { z } from "zod";
import { normalizeCp } from "../shop/session";

/** Formularios de la cuenta (Club Tésera). Puro: todo lo del navegador pasa por Zod. */

export const emailField = z
  .string({ error: "Escribí tu email." })
  .trim()
  .toLowerCase()
  .max(160, "Revisá el email.")
  .email("Revisá el email.");

/** 8 caracteres mínimo, sin reglas raras (NIST 800-63B). Tope para no hashear textos enormes. */
export const newPasswordField = z
  .string({ error: "Elegí una contraseña." })
  .min(8, "Usá al menos 8 caracteres.")
  .max(200, "Máximo 200 caracteres.");

const passwordField = z
  .string({ error: "Escribí tu contraseña." })
  .min(1, "Escribí tu contraseña.")
  .max(200);

export const registerSchema = z.object({
  name: z.string().trim().max(120).optional(),
  email: emailField,
  password: newPasswordField,
});

export const loginSchema = z.object({ email: emailField, password: passwordField });

export const forgotSchema = z.object({ email: emailField });

export const resetSchema = z.object({
  token: z.string().min(20).max(100),
  password: newPasswordField,
});

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

export const CP_ERROR = "Revisá el código postal: son 4 números, por ej. 7600.";

/** Datos de entrega guardados (todos opcionales: se completan en el checkout). */
export const profileSchema = z.object({
  name: text(120),
  phone: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === "" || /^[\d\s()+-]{8,30}$/.test(v), "Revisá el teléfono.")
    .transform((v) => v || null),
  street: text(120),
  streetNumber: text(12),
  floor: text(40),
  locality: text(80),
  // Acepta el CP completo que autocompleta el navegador ("B7602XAB") y guarda los 4 números.
  postalCode: z
    .string()
    .trim()
    .refine((v) => v === "" || normalizeCp(v) !== null, CP_ERROR)
    .transform((v) => (v ? normalizeCp(v) : null)),
  province: text(60),
  provinceId: z.coerce.number().int().positive().nullable().catch(null),
  deliveryNotes: text(200),
});

export type ProfileInput = z.output<typeof profileSchema>;

/** Primer error por campo. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

/** Adónde volver después de entrar: solo rutas propias (nunca otra URL). */
export function safeNext(raw: unknown): string {
  const v = typeof raw === "string" ? raw : "";
  return /^\/(?!\/)[\w\-/?=&%.]*$/.test(v) && !v.startsWith("/panel") ? v : "/cuenta";
}
