import "server-only";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { db } from "../db";
import { COOKIES } from "../shop/constants";
import { createSession, deleteSession, sessionCustomer } from "./service";

/**
 * Sesión del cliente en una cookie propia (httpOnly, SameSite=Lax), separada del login del panel:
 * una cuenta del club nunca da acceso al panel. Se lee siempre dentro de <Suspense> o una action.
 */

export async function currentCustomer() {
  await connection(); // la sesión vence: se compara con la hora de cada request
  return sessionCustomer(db(), (await cookies()).get(COOKIES.account)?.value);
}

export async function startSession(customerId: string) {
  const { token, expiresAt } = await createSession(db(), customerId);
  (await cookies()).set(COOKIES.account, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const jar = await cookies();
  await deleteSession(db(), jar.get(COOKIES.account)?.value);
  jar.delete(COOKIES.account);
}

/** IP del pedido (solo para el límite de intentos; se guarda hasheada). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}
