import "server-only";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { db } from "../db";
import { COOKIES, COOKIE_MAX_AGE } from "../shop/constants";
import { createSession, deleteSession, saveDiscreetPref, sessionCustomer } from "./service";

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
  const jar = await cookies();
  jar.set(COOKIES.account, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  await syncDiscreetOnLogin(customerId, jar);
}

/**
 * Modo discreto al entrar: si la cuenta lo tiene, se prende en este dispositivo; si estaba
 * prendido acá y la cuenta no lo tenía, se guarda en la cuenta (gana "prendido").
 */
async function syncDiscreetOnLogin(customerId: string, jar: Awaited<ReturnType<typeof cookies>>) {
  const c = await db().customer.findUnique({
    where: { id: customerId },
    select: { discreet: true },
  });
  const here = jar.get(COOKIES.discrete)?.value === "1";
  if (c?.discreet && !here) {
    jar.set(COOKIES.discrete, "1", {
      path: "/",
      maxAge: COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: false, // lo lee el script inline antes de pintar
    });
  } else if (here && c && !c.discreet) {
    await saveDiscreetPref(db(), customerId, true);
  }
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
