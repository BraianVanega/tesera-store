import "server-only";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { db } from "./db";
import { env } from "./env";

/**
 * Login del panel (Fase 5.5, docs/08): Google + allowlist en la tabla `User`.
 *
 * - Sesión JWT en cookie httpOnly (sin tablas de Auth.js).
 * - Solo entra un email que esté en `User` (`pnpm panel:user add`). El rol NO viaja en el token:
 *   `requirePanelUser` lo relee de la base en cada request, así sacar a alguien corta el acceso ya.
 * - Lee AUTH_SECRET, AUTH_GOOGLE_ID y AUTH_GOOGLE_SECRET del entorno.
 * - Logs sin emails (docs/07).
 */

export function authConfigured(): boolean {
  const e = env();
  return !!(e.AUTH_SECRET && e.AUTH_GOOGLE_ID && e.AUTH_GOOGLE_SECRET);
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true, // detrás de Vercel; Google valida el host con los redirect URIs registrados
  providers: [Google],
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/panel/entrar", error: "/panel/entrar" },
  logger: {
    // Auth.js loguea el error completo (puede incluir el email): solo dejamos el tipo.
    error: (e) => console.error(`[auth] ${e.name}`),
    warn: () => {},
    debug: () => {},
  },
  callbacks: {
    async signIn({ user }) {
      const email = user.email?.toLowerCase();
      if (!email) return false;
      const allowed = await db().user.findUnique({ where: { email }, select: { id: true } });
      return !!allowed;
    },
  },
});
