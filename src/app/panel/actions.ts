"use server";

import { signIn, signOut } from "@/lib/auth";

/** Login con Google. Solo entra un email que esté en `User` (callback `signIn` de lib/auth.ts). */
export async function signInAction() {
  await signIn("google", { redirectTo: "/panel/catalogo" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/panel/entrar" });
}
