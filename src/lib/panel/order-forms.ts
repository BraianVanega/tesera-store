import { z } from "zod";
import { ORDER_CODE_RE } from "../orders/code";

/**
 * Filtros, formularios y helpers de los pedidos del panel. Puro: todo lo que llega del navegador
 * pasa por Zod antes de tocar la base.
 */

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Grupos de estado de la lista (en castellano en la URL). */
export const STATUS_GROUPS = {
  cobrar: ["PENDING_PAYMENT"],
  pagados: ["PAID", "FULFILLING"],
  enviados: ["SHIPPED"],
  entregados: ["DELIVERED"],
  cancelados: ["CANCELLED"],
} as const;
export type StatusGroup = keyof typeof STATUS_GROUPS;

export const orderFiltersSchema = z.object({
  q: z
    .string()
    .trim()
    .toUpperCase()
    .max(12)
    .regex(/^[A-Z0-9-]*$/)
    .catch(""),
  estado: z.enum(["", ...(Object.keys(STATUS_GROUPS) as StatusGroup[])]).catch(""),
  pago: z.enum(["", "MP", "TRANSFER"]).catch(""),
  zona: z.enum(["", "MDP", "AMBA", "INTERIOR"]).catch(""),
  page: z.coerce.number().int().min(1).max(1000).catch(1),
});
export type OrderFilters = z.infer<typeof orderFiltersSchema>;

export function parseOrderFilters(sp: Record<string, string | string[] | undefined>) {
  return orderFiltersSchema.parse({
    q: first(sp.q),
    estado: first(sp.estado),
    pago: first(sp.pago),
    zona: first(sp.zona),
    page: first(sp.page) || 1,
  });
}

export function orderFiltersQuery(f: OrderFilters, change: Partial<OrderFilters> = {}): string {
  const merged = { ...f, page: 1, ...change };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v === "" || (k === "page" && v === 1)) continue;
    params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

// ── Acciones sobre un pedido ──────────────────────────────────────────

export const ORDER_INTENTS = [
  "markPaid",
  "cancel",
  "deliverLocal",
  "deliverEncargos",
  "deliverSupplier",
  "retryDispatch",
  "resolve",
] as const;

export const orderActionSchema = z.object({
  code: z.string().regex(ORDER_CODE_RE),
  intent: z.enum(ORDER_INTENTS),
  /** A dónde volver: solo rutas propias del panel. */
  back: z
    .string()
    .regex(/^\/panel\/(hoy|pedidos(\/[A-Z0-9-]+)?)(\?[\w=&%.+-]*)?$/)
    .catch("/panel/hoy"),
});

export function readOrderAction(form: FormData) {
  return orderActionSchema.safeParse({
    code: form.get("code"),
    intent: form.get("intent"),
    back: form.get("back") ?? undefined,
  });
}

// ── Contacto ──────────────────────────────────────────────────────────

/**
 * Teléfono argentino → número de WhatsApp (549 + característica + número, sin 0 ni 15).
 * Devuelve null si no se puede interpretar con seguridad (el panel muestra el teléfono igual).
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  let d = (phone ?? "").replace(/\D/g, "");
  if (d.startsWith("549")) d = d.slice(3);
  else if (d.startsWith("54")) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length === 12) {
    // Con el 15 después de la característica (de 3, 2 o 4 dígitos; MdP = 223).
    const at = [3, 2, 4].find((i) => d.slice(i, i + 2) === "15");
    if (at == null) return null;
    d = d.slice(0, at) + d.slice(at + 2);
  }
  return d.length === 10 ? `549${d}` : null;
}

/** Link de WhatsApp al cliente con un saludo neutro (sin nombres de productos, docs/07). */
export function whatsappToCustomer(phone: string | null | undefined, code: string) {
  const n = whatsappNumber(phone);
  if (!n) return null;
  const text = `Hola! Te escribimos por tu pedido ${code}.`;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

/** Tiempo restante para pagar, en texto corto ("5 h 20 min", "vencido"). */
export function timeLeft(due: Date | null, now: Date): { text: string; urgent: boolean } {
  if (!due) return { text: "sin vencimiento", urgent: false };
  const ms = due.getTime() - now.getTime();
  if (ms <= 0) return { text: "vencido", urgent: true };
  const min = Math.floor(ms / 60_000);
  const h = Math.floor(min / 60);
  const text = h ? `${h} h ${min % 60} min` : `${min} min`;
  return { text, urgent: ms < 3 * 60 * 60_000 };
}

// ── Ganancia (solo OWNER) ─────────────────────────────────────────────

export type ProfitInput = {
  paymentMethod: "MP" | "TRANSFER";
  total: number;
  shippingCost: number;
  items: { quantity: number; unitCost: number | null; source: "LOCAL" | "ENCARGO" | "DROPSHIP" }[];
};

/**
 * Ganancia estimada de un pedido: total cobrado − comisión de MP (si pagó con MP) − costo de la
 * mercadería − envío que nos cobran − cargo de SM por pedido dropship. Sin costo conocido → null.
 */
export function orderProfit(
  o: ProfitInput,
  fees: { mpFeePct: number; smDropshipFee: number },
): number | null {
  let goods = 0;
  for (const i of o.items) {
    if (i.unitCost == null) return null;
    goods += i.quantity * i.unitCost;
  }
  const mp = o.paymentMethod === "MP" ? Math.round((o.total * fees.mpFeePct) / 100) : 0;
  const sm = o.items.some((i) => i.source === "DROPSHIP") ? fees.smDropshipFee : 0;
  return o.total - mp - goods - o.shippingCost - sm;
}

// ── Textos del panel ──────────────────────────────────────────────────

export const ZONE_LABEL = { MDP: "Mar del Plata", AMBA: "AMBA", INTERIOR: "Interior" } as const;
export const PAYMENT_LABEL = { MP: "Mercado Pago", TRANSFER: "Transferencia" } as const;
export const SOURCE_LABEL = {
  LOCAL: "de tu stock",
  ENCARGO: "a pedir a SM",
  DROPSHIP: "lo manda SM",
} as const;

/** "02/12 14:05" en hora de Argentina (UTC−3 fijo, sin horario de verano; no depende de ICU). */
export function shortDate(d: Date): string {
  const ar = new Date(d.getTime() - 3 * 60 * 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(ar.getUTCDate())}/${p(ar.getUTCMonth() + 1)} ${p(ar.getUTCHours())}:${p(ar.getUTCMinutes())}`;
}
