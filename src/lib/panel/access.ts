/**
 * Quién puede qué en el panel (docs/08). Puro: lo usan `session.ts` y los tests.
 * `OWNER` (Brai) puede todo; `OPERATOR` (Eric) opera, pero no ve costos ni toca el catálogo.
 */

export type PanelRole = "OWNER" | "OPERATOR";
export type PanelUser = { id: string; email: string; role: PanelRole };

const RANK: Record<PanelRole, number> = { OPERATOR: 1, OWNER: 2 };

export function hasRole(role: PanelRole, required: PanelRole): boolean {
  return RANK[role] >= RANK[required];
}

export type AccessResult =
  | { ok: true; user: PanelUser }
  /** Sin sesión válida → a la pantalla de login. */
  | { ok: false; reason: "no-session" }
  /** Sesión de alguien sin acceso (no está en la allowlist o no le alcanza el rol). */
  | { ok: false; reason: "forbidden" };

/**
 * Decide el acceso con el email de la sesión y el usuario leído de la base EN ESTE request
 * (así sacar a alguien de la allowlist le corta el acceso sin esperar que venza la sesión).
 */
export async function resolveAccess(
  required: PanelRole,
  deps: {
    sessionEmail: () => Promise<string | null | undefined>;
    findUser: (email: string) => Promise<PanelUser | null>;
  },
): Promise<AccessResult> {
  const email = (await deps.sessionEmail())?.toLowerCase();
  if (!email) return { ok: false, reason: "no-session" };
  const user = await deps.findUser(email);
  if (!user || !hasRole(user.role, required)) return { ok: false, reason: "forbidden" };
  return { ok: true, user };
}
