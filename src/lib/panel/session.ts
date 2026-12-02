import "server-only";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { auth, authConfigured } from "../auth";
import { db } from "../db";
import { resolveAccess, type PanelRole, type PanelUser } from "./access";

/**
 * Autorización del panel. Se llama en CADA página y CADA server action (el proxy solo hace una
 * redirección optimista). El rol se relee de la base en cada request.
 */

async function access(required: PanelRole) {
  // Siempre por request: nunca prerenderizar el resultado del permiso (ni con el entorno del build).
  await connection();
  if (!authConfigured()) return { ok: false as const, reason: "no-session" as const };
  return resolveAccess(required, {
    sessionEmail: async () => (await auth())?.user?.email,
    findUser: (email) =>
      db().user.findUnique({ where: { email }, select: { id: true, email: true, role: true } }),
  });
}

/** Para páginas: sin sesión → login; sin permiso → 404 (el panel no se anuncia). */
export async function requirePanelPage(required: PanelRole): Promise<PanelUser> {
  const r = await access(required);
  if (r.ok) return r.user;
  if (r.reason === "no-session") redirect("/panel/entrar");
  notFound();
}

export class PanelAccessError extends Error {
  constructor() {
    super("No tenés acceso a esta acción.");
  }
}

/** Para server actions: sin permiso → error (nunca se ejecuta el cambio). */
export async function requirePanelAction(required: PanelRole): Promise<PanelUser> {
  const r = await access(required);
  if (!r.ok) throw new PanelAccessError();
  return r.user;
}
