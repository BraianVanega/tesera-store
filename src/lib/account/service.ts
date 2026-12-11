import type { Prisma, PrismaClient } from "@prisma/client";
import { listPublishedByIds } from "../catalog/queries";
import { config } from "../config";
import { inStock } from "../domain/availability";
import { welcomeEligible } from "../domain/club";
import type { CheckoutForm } from "../shop/checkout";
import type { ProfileInput } from "./forms";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password";
import { attemptKey, hashToken, newToken } from "./tokens";

/**
 * Cuentas del Club Tésera (Brai, 09/12). Recibe el cliente de Prisma por parámetro (la app usa
 * `db()`, los tests una base propia). Nunca loguea emails ni contraseñas.
 */

const HOUR = 3_600_000;
const C = config.club;

export const GENERIC_LOGIN_ERROR = "El email o la contraseña no coinciden.";
export const TOO_MANY = "Demasiados intentos. Probá de nuevo en unos minutos.";

// ── Límite de intentos ────────────────────────────────

async function failures(db: PrismaClient, key: string, now: Date): Promise<number> {
  const since = new Date(now.getTime() - C.loginWindowMinutes * 60_000);
  return db.authAttempt.count({ where: { key, createdAt: { gte: since } } });
}

async function recordFailure(db: PrismaClient, keys: string[], now: Date) {
  await db.authAttempt.createMany({ data: keys.map((key) => ({ key, createdAt: now })) });
}

/** Limpieza de intentos viejos (la llama el cron de mantenimiento). */
export async function purgeAuthAttempts(db: PrismaClient, now: Date = new Date()) {
  const before = new Date(now.getTime() - 24 * HOUR);
  await db.authAttempt.deleteMany({ where: { createdAt: { lt: before } } });
  await db.customerSession.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.customerToken.deleteMany({ where: { expiresAt: { lt: before } } });
}

// ── Alta, login y sesión ──────────────────────────────

export type AuthResult = { ok: true; customerId: string } | { ok: false; error: string };

export async function registerCustomer(
  db: PrismaClient,
  input: { name?: string; email: string; password: string },
  ip: string,
  now: Date = new Date(),
): Promise<AuthResult> {
  const ipKey = attemptKey("ip", `register:${ip}`);
  if ((await failures(db, ipKey, now)) >= C.maxFailuresPerIp) return { ok: false, error: TOO_MANY };
  const exists = await db.customer.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (exists) {
    // Cuenta repetida: cuenta como intento (frena a quien prueba emails en serie).
    await recordFailure(db, [ipKey], now);
    return {
      ok: false,
      error:
        "No pudimos crear la cuenta con ese email. Si ya tenés una, entrá o elegí una contraseña nueva.",
    };
  }
  const customer = await db.customer.create({
    data: {
      email: input.email,
      name: input.name || null,
      passwordHash: await hashPassword(input.password),
    },
    select: { id: true },
  });
  return { ok: true, customerId: customer.id };
}

/** Mismo mensaje si el email no existe o la contraseña no coincide; scrypt corre siempre. */
export async function authenticate(
  db: PrismaClient,
  input: { email: string; password: string },
  ip: string,
  now: Date = new Date(),
): Promise<AuthResult> {
  const emailKey = attemptKey("email", input.email);
  const ipKey = attemptKey("ip", ip);
  const [byEmail, byIp] = await Promise.all([
    failures(db, emailKey, now),
    failures(db, ipKey, now),
  ]);
  if (byEmail >= C.maxFailuresPerEmail || byIp >= C.maxFailuresPerIp) {
    return { ok: false, error: TOO_MANY };
  }
  const customer = await db.customer.findUnique({
    where: { email: input.email },
    select: { id: true, passwordHash: true },
  });
  const ok = await verifyPassword(input.password, customer?.passwordHash ?? DUMMY_HASH);
  if (!customer || !ok) {
    await recordFailure(db, [emailKey, ipKey], now);
    return { ok: false, error: GENERIC_LOGIN_ERROR };
  }
  await db.authAttempt.deleteMany({ where: { key: emailKey } });
  return { ok: true, customerId: customer.id };
}

export async function createSession(db: PrismaClient, customerId: string, now: Date = new Date()) {
  const { token, hash } = newToken();
  const expiresAt = new Date(now.getTime() + C.sessionDays * 24 * HOUR);
  await db.customerSession.create({ data: { customerId, tokenHash: hash, expiresAt } });
  return { token, expiresAt };
}

const sessionCustomerSelect = {
  id: true,
  email: true,
  name: true,
  phone: true,
  emailVerifiedAt: true,
  street: true,
  streetNumber: true,
  floor: true,
  locality: true,
  postalCode: true,
  provinceId: true,
  province: true,
  deliveryNotes: true,
  discreet: true,
} satisfies Prisma.CustomerSelect;

export type SessionCustomer = Prisma.CustomerGetPayload<{ select: typeof sessionCustomerSelect }>;

export async function sessionCustomer(
  db: PrismaClient,
  token: string | undefined,
  now: Date = new Date(),
): Promise<SessionCustomer | null> {
  if (!token) return null;
  const s = await db.customerSession.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { expiresAt: true, customer: { select: sessionCustomerSelect } },
  });
  if (!s || s.expiresAt <= now) return null;
  return s.customer;
}

export async function deleteSession(db: PrismaClient, token: string | undefined) {
  if (!token) return;
  await db.customerSession.deleteMany({ where: { tokenHash: hashToken(token) } });
}

// ── Links por email ───────────────────────────────────

async function issueToken(
  db: PrismaClient,
  customerId: string,
  kind: "VERIFY_EMAIL" | "RESET_PASSWORD",
  hours: number,
  now: Date,
): Promise<string> {
  const { token, hash } = newToken();
  await db.$transaction([
    db.customerToken.deleteMany({ where: { customerId, kind, usedAt: null } }),
    db.customerToken.create({
      data: {
        customerId,
        kind,
        tokenHash: hash,
        expiresAt: new Date(now.getTime() + hours * HOUR),
      },
    }),
  ]);
  return token;
}

async function consumeToken(
  db: PrismaClient,
  token: string,
  kind: "VERIFY_EMAIL" | "RESET_PASSWORD",
  now: Date,
): Promise<string | null> {
  const t = await db.customerToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!t || t.kind !== kind || t.usedAt || t.expiresAt <= now) return null;
  const used = await db.customerToken.updateMany({
    where: { id: t.id, usedAt: null },
    data: { usedAt: now },
  });
  return used.count === 1 ? t.customerId : null;
}

export function issueVerifyToken(db: PrismaClient, customerId: string, now: Date = new Date()) {
  return issueToken(db, customerId, "VERIFY_EMAIL", C.verifyEmailHours, now);
}

export async function verifyEmail(
  db: PrismaClient,
  token: string,
  now: Date = new Date(),
): Promise<boolean> {
  const customerId = await consumeToken(db, token, "VERIFY_EMAIL", now);
  if (!customerId) return false;
  await db.customer.update({ where: { id: customerId }, data: { emailVerifiedAt: now } });
  return true;
}

/**
 * Pedido de contraseña nueva. Devuelve el token solo si la cuenta existe; quien llama muestra
 * siempre el mismo mensaje. Límite por email para no usar la tienda para mandar spam.
 */
export async function requestPasswordReset(
  db: PrismaClient,
  email: string,
  ip: string,
  now: Date = new Date(),
): Promise<{ token: string } | null> {
  const key = attemptKey("reset", email);
  const ipKey = attemptKey("ip", `reset:${ip}`);
  const [byEmail, byIp] = await Promise.all([failures(db, key, now), failures(db, ipKey, now)]);
  if (byEmail >= 3 || byIp >= C.maxFailuresPerIp) return null;
  await recordFailure(db, [key, ipKey], now);
  const c = await db.customer.findUnique({ where: { email }, select: { id: true } });
  if (!c) return null;
  return { token: await issueToken(db, c.id, "RESET_PASSWORD", C.resetPasswordHours, now) };
}

/** Contraseña nueva: cierra todas las sesiones y, como probó que es su email, lo verifica. */
export async function resetPassword(
  db: PrismaClient,
  token: string,
  password: string,
  now: Date = new Date(),
): Promise<string | null> {
  const customerId = await consumeToken(db, token, "RESET_PASSWORD", now);
  if (!customerId) return null;
  const passwordHash = await hashPassword(password);
  const c = await db.customer.findUniqueOrThrow({
    where: { id: customerId },
    select: { emailVerifiedAt: true },
  });
  await db.$transaction([
    db.customer.update({
      where: { id: customerId },
      data: { passwordHash, emailVerifiedAt: c.emailVerifiedAt ?? now },
    }),
    db.customerSession.deleteMany({ where: { customerId } }),
  ]);
  return customerId;
}

// ── Datos guardados y baja ────────────────────────────

export async function saveProfile(db: PrismaClient, customerId: string, p: ProfileInput) {
  await db.customer.update({ where: { id: customerId }, data: p });
}

/** Guarda en la cuenta los datos que se usaron en el checkout (si la persona lo pidió). */
export async function saveFromCheckout(
  db: PrismaClient,
  customerId: string,
  f: CheckoutForm,
  postalCode: string,
) {
  await db.customer.update({
    where: { id: customerId },
    data: {
      name: f.name,
      phone: f.phone,
      street: f.street,
      streetNumber: f.number,
      floor: f.floor || null,
      locality: f.locality,
      postalCode,
      provinceId: f.provinceId ?? null,
      province: f.province,
      deliveryNotes: f.notes || null,
    },
  });
}

/**
 * Baja de la cuenta: se borran la cuenta, sus sesiones, links y avisos. Los pedidos quedan (son
 * registros de venta) pero sin el vínculo a la cuenta; su anonimización es aparte (docs/07).
 */
export async function deleteCustomer(db: PrismaClient, customerId: string) {
  await db.customer.delete({ where: { id: customerId } });
}

// ── Modo discreto ─────────────────────────────────────

/** Guarda si la cuenta usa el modo discreto (se aplica al entrar desde cualquier dispositivo). */
export async function saveDiscreetPref(db: PrismaClient, customerId: string, on: boolean) {
  await db.customer.update({ where: { id: customerId }, data: { discreet: on } });
}

// ── Bienvenida del club ───────────────────────────────

/**
 * ¿Le toca la bienvenida? Se miran los pedidos de la cuenta, de su email y de su teléfono (y los
 * del formulario del checkout), para que no se repita con otra cuenta o comprando como invitado.
 */
export async function isWelcomeEligible(
  db: PrismaClient,
  c: Pick<SessionCustomer, "id" | "email" | "phone" | "emailVerifiedAt">,
  extra: { email?: string; phone?: string } = {},
): Promise<boolean> {
  if (!c.emailVerifiedAt) return false;
  const or: Prisma.OrderWhereInput[] = [{ customerId: c.id }, { customerEmail: c.email }];
  for (const phone of [c.phone, extra.phone]) if (phone) or.push({ customerPhone: phone });
  if (extra.email) or.push({ customerEmail: extra.email });
  const previousOrders = await db.order.findMany({
    where: { OR: or },
    select: { status: true, discount: true },
  });
  return welcomeEligible({ emailVerified: true, previousOrders });
}

// ── Historial ─────────────────────────────────────────

export async function listCustomerOrders(db: PrismaClient, customerId: string) {
  return db.order.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      code: true,
      status: true,
      total: true,
      createdAt: true,
      trackingToken: true,
      items: { select: { productId: true, quantity: true } },
    },
  });
}

// ── Avisos de stock ───────────────────────────────────

export async function addStockAlert(db: PrismaClient, customerId: string, productId: string) {
  await db.stockAlert.upsert({
    where: { customerId_productId: { customerId, productId } },
    create: { customerId, productId },
    update: { notifiedAt: null },
  });
}

export async function removeStockAlert(db: PrismaClient, customerId: string, productId: string) {
  await db.stockAlert.deleteMany({ where: { customerId, productId } });
}

export async function hasStockAlert(db: PrismaClient, customerId: string, productId: string) {
  const a = await db.stockAlert.findUnique({
    where: { customerId_productId: { customerId, productId } },
    select: { notifiedAt: true },
  });
  return !!a && a.notifiedAt === null;
}

export async function listStockAlerts(db: PrismaClient, customerId: string) {
  const alerts = await db.stockAlert.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    select: { productId: true, notifiedAt: true },
  });
  const products = await listPublishedByIds(
    db,
    alerts.map((a) => a.productId),
  );
  const byId = new Map(products.map((p) => [p.id, p]));
  return alerts.flatMap((a) => {
    const p = byId.get(a.productId);
    return p
      ? [{ product: p, available: inStock(p.availabilityInput), notified: !!a.notifiedAt }]
      : [];
  });
}

/**
 * Avisa a quien esperaba un producto que volvió a tener stock: un email por persona (sin nombrar
 * productos) y cada aviso se marca una sola vez. Lo llama el cron de stock.
 */
export async function notifyStockAlerts(
  db: PrismaClient,
  send: (email: string) => Promise<void>,
  now: Date = new Date(),
): Promise<number> {
  const pending = await db.stockAlert.findMany({
    where: { notifiedAt: null },
    select: { id: true, productId: true, customer: { select: { id: true, email: true } } },
  });
  if (!pending.length) return 0;
  const products = await listPublishedByIds(db, [...new Set(pending.map((a) => a.productId))]);
  const back = new Set(products.filter((p) => inStock(p.availabilityInput)).map((p) => p.id));
  const ready = pending.filter((a) => back.has(a.productId));
  const byCustomer = new Map<string, { email: string; ids: string[] }>();
  for (const a of ready) {
    const entry = byCustomer.get(a.customer.id) ?? { email: a.customer.email, ids: [] };
    entry.ids.push(a.id);
    byCustomer.set(a.customer.id, entry);
  }
  for (const { email, ids } of byCustomer.values()) {
    await db.stockAlert.updateMany({ where: { id: { in: ids } }, data: { notifiedAt: now } });
    await send(email);
  }
  return byCustomer.size;
}
