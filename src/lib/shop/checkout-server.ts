import "server-only";
import { cacheLife } from "next/cache";
import { db } from "../db";
import { expandSmLines } from "../domain/combo";
import { loadSmRecipes } from "../sm/recipes";
import { smClient, smQuoter } from "../sm/server";
import { isWelcomeEligible, type SessionCustomer } from "../account/service";
import {
  buildCheckout,
  type CheckoutForm,
  type CheckoutPlan,
  type ClubContext,
  needsQuote,
  type QuotedOption,
} from "./checkout";
import { getCartProducts, getFreeShipping, readCart, readZone } from "./data";

/** Lecturas del checkout (servidor). Leen cookies: siempre dentro de <Suspense> o de una action. */

export async function loadCheckout() {
  const [cart, zone, thresholds] = await Promise.all([readCart(), readZone(), getFreeShipping()]);
  if (!zone) return null;
  const products = await getCartProducts(cart.lines.map((l) => l.id));
  return {
    cart,
    zone,
    products,
    thresholds,
    checkout: buildCheckout(cart, products, zone, [], thresholds),
  };
}

export type CheckoutQuote = { quoteId: string | null; options: QuotedOption[]; agencyId?: string };

/**
 * Cotización de CHECKOUT (con calle y número, y sucursal si aplica): su `quoteId` es el que se
 * manda a SM al despachar (docs/04). Ítems = SKUs de SM de las líneas, con los combos desarmados.
 */
export async function quoteForCheckout(
  c: CheckoutPlan,
  addr: {
    street: string;
    number: string;
    locality: string;
    provinceId?: number;
    agencyId?: string;
  },
): Promise<CheckoutQuote | null> {
  if (!needsQuote(c)) return null;
  const quote = smQuoter();
  if (!quote) throw new Error("SM no está configurado");
  const { recipes } = await loadSmRecipes(
    db(),
    c.lines.map((l) => l.productId),
  );
  const expanded = expandSmLines(c.lines, recipes);
  if (expanded.missing.length) throw new Error("Producto sin SKU de SM");
  const items = expanded.lines.map((l) => ({ sku: l.sku, cantidad: l.quantity }));

  const q = await quote(
    {
      cp: c.zone.cp,
      items,
      calle: addr.street,
      numero: addr.number,
      localidad: addr.locality,
      provinciaId: addr.provinceId,
      agencyId: addr.agencyId,
    },
    "checkout",
  );
  return {
    quoteId: q.quoteId,
    options: q.options.map((o) => ({
      code: o.code,
      label: o.label,
      toAgency: o.toAgency,
      price: o.price,
      minDays: o.minDays,
      maxDays: o.maxDays,
    })),
    agencyId: addr.agencyId,
  };
}

/** Provincias de SM (cambian muy poco: cache de días). Sin SM, lista vacía. */
export async function getProvinces(): Promise<{ id: number; name: string }[]> {
  "use cache";
  cacheLife("days");
  const c = smClient();
  if (!c) return [];
  try {
    const r = await c.provinces();
    return r.items
      .map((p) => ({ id: p.id, name: p.descripcion }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  } catch {
    return [];
  }
}

export async function getAgencies(provinceId: number, cp: string) {
  const c = smClient();
  if (!c) return [];
  const r = await c.agencies(provinceId, cp);
  return r.items.map((a) => ({
    code: a.codigo,
    name: a.nombre,
    address: `${a.direccion}, ${a.localidad}`,
  }));
}

/** Contexto del Club Tésera para mostrar los totales (el pedido lo recalcula igual al crearse). */
export async function clubContextFor(
  customer: SessionCustomer | null,
  form: Pick<CheckoutForm, "email" | "phone">,
  c: CheckoutPlan,
): Promise<ClubContext | undefined> {
  if (!customer) return undefined;
  const [eligible, { costs }] = await Promise.all([
    isWelcomeEligible(db(), customer, { email: form.email, phone: form.phone }),
    loadSmRecipes(
      db(),
      c.lines.map((l) => l.productId),
    ),
  ]);
  return { eligible, costs };
}
