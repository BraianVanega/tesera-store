"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import {
  fieldErrors,
  forgotSchema,
  loginSchema,
  profileSchema,
  registerSchema,
  resetSchema,
  safeNext,
} from "@/lib/account/forms";
import {
  addStockAlert,
  authenticate,
  deleteCustomer,
  issueVerifyToken,
  listCustomerOrders,
  registerCustomer,
  removeStockAlert,
  requestPasswordReset,
  resetPassword,
  saveDiscreetPref,
  saveProfile,
} from "@/lib/account/service";
import { clientIp, currentCustomer, endSession, startSession } from "@/lib/account/session";
import { db } from "@/lib/db";
import { provinceFromCpa, provinceName } from "@/lib/domain/postal";
import { getProvinces } from "@/lib/shop/checkout-server";
import { sendAccountEmail, sendSignupNotice } from "@/lib/email/send";
import { env } from "@/lib/env";
import { ORDER_CODE_RE } from "@/lib/orders/code";
import { getCartProducts, readCart } from "@/lib/shop/data";
import { COOKIES, COOKIE_MAX_AGE, serializeCart, setQty } from "@/lib/shop/session";

/**
 * Acciones del Club Tésera. Todo pasa por Zod; nunca se loguean emails ni contraseñas. Los
 * mensajes de error no revelan si un email tiene cuenta (salvo al crearla, con límite por IP).
 */

export type FormState = {
  error?: string;
  errors?: Record<string, string>;
  ok?: string;
  /** Lo que se escribió (nunca contraseñas): React vacía el formulario después de cada envío. */
  values?: Record<string, string>;
};

const keep = (form: FormData, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, str(form, k) ?? ""]));

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : undefined;
};

const link = (path: string) => new URL(path, env().SITE_URL).toString();

function sendVerify(customerId: string, email: string) {
  after(async () => {
    const token = await issueVerifyToken(db(), customerId);
    await sendAccountEmail(db(), email, "verify", link(`/cuenta/verificar?t=${token}`));
  });
}

export async function registerAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse({
    name: str(form, "name") || undefined,
    email: str(form, "email"),
    password: str(form, "password"),
  });
  const values = keep(form, ["name", "email"]);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const r = await registerCustomer(db(), parsed.data, await clientIp());
  if (!r.ok) return { error: r.error, values };
  await startSession(r.customerId);
  sendVerify(r.customerId, parsed.data.email);
  // Aviso interno a Brai (Brai, 13/12): después de responder, no demora el alta.
  after(() => sendSignupNotice(db(), parsed.data));
  redirect(safeNext(str(form, "next")));
}

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: str(form, "email"),
    password: str(form, "password"),
  });
  const values = keep(form, ["email"]);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const r = await authenticate(db(), parsed.data, await clientIp());
  if (!r.ok) return { error: r.error, values };
  await startSession(r.customerId);
  redirect(safeNext(str(form, "next")));
}

export async function logoutAction() {
  await endSession();
  redirect("/");
}

export async function forgotAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = forgotSchema.safeParse({ email: str(form, "email") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: keep(form, ["email"]) };
  const email = parsed.data.email;
  const r = await requestPasswordReset(db(), email, await clientIp());
  if (r) {
    after(() => sendAccountEmail(db(), email, "reset", link(`/cuenta/restablecer?t=${r.token}`)));
  }
  // Mismo mensaje haya o no cuenta con ese email.
  return {
    ok: "Si hay una cuenta con ese email, te mandamos un link para elegir una contraseña nueva.",
  };
}

export async function resetAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = resetSchema.safeParse({
    token: str(form, "token"),
    password: str(form, "password"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const customerId = await resetPassword(db(), parsed.data.token, parsed.data.password);
  if (!customerId) {
    return { error: "El link venció o ya se usó. Pedí uno nuevo desde «Olvidé mi contraseña»." };
  }
  await startSession(customerId);
  redirect("/cuenta?msg=clave");
}

async function requireCustomer() {
  const c = await currentCustomer();
  if (!c) redirect("/cuenta/entrar");
  return c;
}

export async function resendVerifyAction(): Promise<void> {
  const c = await requireCustomer();
  if (!c.emailVerifiedAt) sendVerify(c.id, c.email);
  redirect("/cuenta?msg=verificacion");
}

export async function saveProfileAction(_prev: FormState, form: FormData): Promise<FormState> {
  const c = await requireCustomer();
  const keys = [
    "name",
    "phone",
    "street",
    "streetNumber",
    "floor",
    "locality",
    "postalCode",
    "province",
    "provinceId",
    "deliveryNotes",
  ];
  const values = keep(form, keys);
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  // Provincia: la elegida; si no, la de la letra del CP completo ("B7602" → Buenos Aires). El
  // nombre sale siempre de la lista de SM por id (el autocompletado puede no avisar al formulario).
  const provinces = await getProvinces();
  const provinceId =
    parsed.data.provinceId ?? provinceFromCpa(values.postalCode ?? "", provinces)?.id ?? null;
  const province = provinceName(provinceId, provinces) ?? parsed.data.province;
  await saveProfile(db(), c.id, { ...parsed.data, provinceId, province });
  return {
    ok: "Guardamos tus datos.",
    values: {
      ...values,
      postalCode: parsed.data.postalCode ?? "",
      provinceId: provinceId ? String(provinceId) : "",
    },
  };
}

export async function deleteAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const c = await requireCustomer();
  if (form.get("confirm") !== "on") return { error: "Marcá la casilla para confirmar." };
  await endSession();
  await deleteCustomer(db(), c.id);
  redirect("/?cuenta=borrada");
}

const code = z.string().regex(ORDER_CODE_RE);

/** "Volver a pedir": suma al carrito lo que sigue publicado de un pedido propio. */
export async function reorderAction(form: FormData) {
  const c = await requireCustomer();
  const parsed = code.safeParse(form.get("code"));
  if (!parsed.success) redirect("/cuenta");
  const order = (await listCustomerOrders(db(), c.id)).find((o) => o.code === parsed.data);
  if (!order) redirect("/cuenta");
  const products = await getCartProducts(order.items.map((i) => i.productId));
  const published = new Set(products.map((p) => p.id));
  let cart = await readCart();
  for (const i of order.items) {
    if (published.has(i.productId)) cart = setQty(cart, i.productId, i.quantity);
  }
  (await cookies()).set(COOKIES.cart, serializeCart(cart), {
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    httpOnly: false, // el "−  n  +" de las tarjetas lee el carrito desde el cliente
  });
  redirect("/carrito");
}

const alertSchema = z.object({
  productId: z.string().min(1).max(40),
  slug: z.string().regex(/^[a-z0-9-]{1,120}$/),
  on: z.enum(["1", "0"]),
  from: z.enum(["cuenta", "ficha"]).catch("ficha"),
});

/** "Avisame cuando vuelva" (ficha de producto). Sin sesión, va a entrar y vuelve a la ficha. */
export async function stockAlertAction(form: FormData) {
  const parsed = alertSchema.safeParse({
    productId: form.get("productId"),
    slug: form.get("slug"),
    on: form.get("on"),
    from: form.get("from"),
  });
  if (!parsed.success) redirect("/sex-shop");
  const back = parsed.data.from === "cuenta" ? "/cuenta" : `/producto/${parsed.data.slug}`;
  const c = await currentCustomer();
  if (!c) redirect(`/cuenta/entrar?next=${encodeURIComponent(back)}`);
  const [exists] = await getCartProducts([parsed.data.productId]);
  if (exists) {
    if (parsed.data.on === "1") await addStockAlert(db(), c.id, parsed.data.productId);
    else await removeStockAlert(db(), c.id, parsed.data.productId);
  }
  redirect(back);
}

/**
 * El modo discreto cambió en este dispositivo (ojo, banner o la cuenta): con sesión, se guarda en
 * la cuenta para aplicarlo al entrar desde otro dispositivo. Sin sesión no hace nada.
 */
export async function syncDiscreetAction(on: unknown): Promise<void> {
  if (typeof on !== "boolean") return;
  const c = await currentCustomer();
  if (c && c.discreet !== on) await saveDiscreetPref(db(), c.id, on);
}
