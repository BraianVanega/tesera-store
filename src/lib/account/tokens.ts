import { createHash, randomBytes } from "node:crypto";

/**
 * Tokens aleatorios para la cookie de sesión y los links por email. En la base se guarda solo el
 * sha256: si alguien lee la base, no puede entrar a ninguna cuenta.
 */
export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Clave del límite de intentos, sin guardar el email ni la IP en claro. */
export function attemptKey(kind: "email" | "ip" | "reset", value: string): string {
  return hashToken(`${kind}:${value.trim().toLowerCase()}`);
}
