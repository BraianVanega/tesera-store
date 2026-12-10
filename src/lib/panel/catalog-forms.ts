import { z } from "zod";
import { CATEGORIES, UNCATEGORIZED, type CategorySlug } from "../catalog/categories";
import { DEFAULT_RULE, parseFixedPrice, parseMargin } from "../catalog/curate";
import { parseComponents } from "../domain/combo";

/**
 * Formularios y filtros del catálogo del panel (Fase 5.5). Puro: valida con Zod todo lo que
 * llega del navegador antes de tocar la base.
 */

const SLUGS = CATEGORIES.map((c) => c.slug) as [CategorySlug, ...CategorySlug[]];
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

// ── Filtros de la lista (van en la URL) ───────────────────────────────

export const catalogFiltersSchema = z.object({
  q: z.string().trim().max(80).catch(""),
  cat: z.enum([...SLUGS, UNCATEGORIZED, ""]).catch(""),
  pub: z.enum(["", "si", "no"]).catch(""),
  stock: z.enum(["", "si"]).catch(""),
  costo: z.enum(["", "nuevo"]).catch(""),
  dest: z.enum(["", "si"]).catch(""),
  page: z.coerce.number().int().min(1).max(1000).catch(1),
});

export type CatalogFilters = z.infer<typeof catalogFiltersSchema>;

export function parseCatalogFilters(sp: Record<string, string | string[] | undefined>) {
  return catalogFiltersSchema.parse({
    q: first(sp.q),
    cat: first(sp.cat),
    pub: first(sp.pub),
    stock: first(sp.stock),
    costo: first(sp.costo),
    dest: first(sp.dest),
    page: first(sp.page) || 1,
  });
}

/** Query string de la lista con cambios (vacíos y la página 1 no se escriben). */
export function filtersQuery(f: CatalogFilters, change: Partial<CatalogFilters> = {}): string {
  const merged = { ...f, page: 1, ...change };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v === "" || (k === "page" && v === 1)) continue;
    params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

// ── Ficha de un producto ──────────────────────────────────────────────

const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.null(), z.undefined()])
  .transform((v) => v === "on" || v === "true");

type PricingFields = {
  pricing: "margin" | "fixed";
  marginPct: number | null | undefined;
  fixedPrice: number | null | undefined;
};

function pricingIssues(v: PricingFields, ctx: z.RefinementCtx) {
  if (v.pricing === "margin" && v.marginPct === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["marginPct"],
      message: "Margen inválido: un número de 0 a 999.",
    });
  }
  if (v.pricing === "fixed" && v.fixedPrice == null) {
    ctx.addIssue({ code: "custom", path: ["fixedPrice"], message: "Poné el precio, ej. 8990." });
  }
}

/** Un solo modo a la vez: precio fijo o margen (margen vacío = el de la categoría). */
const pricingOnly = (v: PricingFields) => ({
  marginPct: v.pricing === "margin" ? (v.marginPct ?? null) : null,
  fixedPrice: v.pricing === "fixed" ? v.fixedPrice! : null, // `pricingIssues` ya exige el precio
});

export const productFormSchema = z
  .object({
    id: z.string().min(1).max(40),
    name: z.string().trim().min(2, "El nombre es muy corto.").max(120, "Máximo 120 caracteres."),
    description: z
      .string()
      .trim()
      .max(2000, "Máximo 2000 caracteres.")
      .transform((v) => v || null),
    category: z.enum(SLUGS, { error: "Elegí una categoría." }),
    pricing: z.enum(["margin", "fixed"]),
    marginPct: z.string().max(10).transform(parseMargin),
    fixedPrice: z.string().max(20).transform(parseFixedPrice),
    isConsumable: checkbox,
    published: checkbox,
    featured: checkbox,
  })
  .superRefine(pricingIssues)
  .transform((v) => ({
    id: v.id,
    name: v.name,
    description: v.description,
    category: v.category,
    ...pricingOnly(v),
    isConsumable: v.isConsumable,
    published: v.published,
    featured: v.featured,
  }));

export type ProductForm = z.output<typeof productFormSchema>;

export function readProductForm(form: FormData) {
  const get = (k: string) => form.get(k) ?? undefined;
  return productFormSchema.safeParse({
    id: get("id"),
    name: get("name"),
    description: get("description") ?? "",
    category: get("category"),
    pricing: get("pricing"),
    marginPct: get("marginPct") ?? "",
    fixedPrice: get("fixedPrice") ?? "",
    isConsumable: form.get("isConsumable"),
    published: form.get("published"),
    featured: form.get("featured"),
  });
}

// ── Tabla de precios ──────────────────────────────────────────────────

/** Máximo de filas por envío (una página de la tabla, con margen). */
export const MAX_PRICE_ROWS = 60;

const priceRowId = z.string().min(1).max(40);

/**
 * Tabla de precios: un campo `p:<id>` por fila con el precio nuevo. Vacío = sin cambio.
 * Devuelve los precios válidos y un error por fila para los inválidos.
 */
export function readPricesForm(form: FormData) {
  const items: { id: string; fixedPrice: number }[] = [];
  const errors: Record<string, string> = {};
  for (const [key, raw] of form.entries()) {
    if (!key.startsWith("p:") || typeof raw !== "string") continue;
    const id = priceRowId.safeParse(key.slice(2));
    if (!id.success || !raw.trim()) continue;
    const price = parseFixedPrice(raw.slice(0, 20));
    if (price == null) errors[id.data] = "Precio inválido: un número, ej. 18990.";
    else items.push({ id: id.data, fixedPrice: price });
  }
  if (items.length > MAX_PRICE_ROWS) {
    return { items: [], errors: { form: `Máximo ${MAX_PRICE_ROWS} precios por vez.` } };
  }
  return { items, errors };
}

// ── Combos ────────────────────────────────────────────────────────────

/** Componentes escritos a mano, uno por línea: `SKU cantidad`. */
const componentsField = z
  .string()
  .max(2000, "Máximo 2000 caracteres.")
  .transform((text, ctx) => {
    const r = parseComponents(text);
    if (r.errors.length) ctx.addIssue({ code: "custom", message: r.errors.join(" · ") });
    return r.items;
  });

export const comboFormSchema = z.object({
  name: z.string().trim().min(2, "El nombre es muy corto.").max(120, "Máximo 120 caracteres."),
  category: z.enum(SLUGS, { error: "Elegí una categoría." }),
  components: componentsField,
});

export type ComboForm = z.output<typeof comboFormSchema>;

export function readComboForm(form: FormData) {
  return comboFormSchema.safeParse({
    name: form.get("name") ?? undefined,
    category: form.get("category") ?? undefined,
    components: form.get("components") ?? "",
  });
}

export const componentsFormSchema = z.object({
  id: z.string().min(1).max(40),
  components: componentsField,
});

export type ComponentsForm = z.output<typeof componentsFormSchema>;

export function readComponentsForm(form: FormData) {
  return componentsFormSchema.safeParse({
    id: form.get("id") ?? undefined,
    components: form.get("components") ?? "",
  });
}

/** Primer error por campo, para mostrarlo al lado de cada input. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const k = String(i.path[0] ?? "form");
    out[k] ??= i.message;
  }
  return out;
}

// ── Acciones en lote ──────────────────────────────────────────────────

export const bulkSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("publish"),
    ids: z.array(z.string().min(1).max(40)).min(1).max(100),
  }),
  z.object({
    action: z.literal("unpublish"),
    ids: z.array(z.string().min(1).max(40)).min(1).max(100),
  }),
  z.object({
    action: z.literal("feature"),
    ids: z.array(z.string().min(1).max(40)).min(1).max(100),
  }),
  z.object({
    action: z.literal("unfeature"),
    ids: z.array(z.string().min(1).max(40)).min(1).max(100),
  }),
  z.object({
    action: z.literal("suggested"),
    ids: z.array(z.string().min(1).max(40)).min(1).max(100),
  }),
  z.object({
    action: z.literal("category"),
    ids: z.array(z.string().min(1).max(40)).min(1).max(100),
    category: z.enum(SLUGS),
  }),
]);

export type BulkInput = z.infer<typeof bulkSchema>;

export function readBulkForm(form: FormData) {
  return bulkSchema.safeParse({
    action: form.get("action"),
    ids: form.getAll("ids"),
    category: form.get("category") ?? undefined,
  });
}

// ── Márgenes por categoría ────────────────────────────────────────────

export const MARGIN_KEYS = [DEFAULT_RULE, ...SLUGS] as const;

const marginValue = z.coerce
  .number({ error: "Tiene que ser un número." })
  .int("Sin decimales.")
  .min(0, "No puede ser negativo.")
  .max(300, "Máximo 300 %.");

export const marginsSchema = z.object(
  Object.fromEntries(MARGIN_KEYS.map((k) => [k, marginValue])) as Record<
    (typeof MARGIN_KEYS)[number],
    typeof marginValue
  >,
);

export function readMarginsForm(form: FormData) {
  return marginsSchema.safeParse(Object.fromEntries(MARGIN_KEYS.map((k) => [k, form.get(k)])));
}
