"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { saveProductAction, type SaveState } from "@/app/panel/catalogo/actions";
import { priceFor, profitBreakdown, type PricingRules } from "@/lib/catalog/curate";
import { marginPctFor } from "@/lib/domain/pricing";
import { formatMoney } from "@/lib/shop/format";

type Props = {
  product: {
    id: string;
    name: string;
    description: string;
    category: string;
    marginPct: number | null;
    fixedPrice: number | null;
    isConsumable: boolean;
    published: boolean;
    featured: boolean;
  };
  cost: number | null;
  /** Precio público sugerido de SM (el piso del precio con margen). */
  suggestedPrice: number | null;
  minPrice: number | null;
  suggested: string | null;
  rules: PricingRules;
  categories: { slug: string; name: string }[];
  fees: { mpFeePct: number; smDropshipFee: number };
};

/**
 * Ficha editable. El cálculo en vivo usa las mismas funciones puras que el servidor
 * (`priceFor`, `profitBreakdown`); el servidor vuelve a validar todo al guardar.
 */
export function ProductEditor({
  product: p,
  cost,
  suggestedPrice,
  minPrice,
  suggested,
  rules,
  categories,
  fees,
}: Props) {
  const [state, action, pending] = useActionState<SaveState, FormData>(saveProductAction, {});
  const [category, setCategory] = useState(p.category);
  const [pricing, setPricing] = useState<"margin" | "fixed">(
    p.fixedPrice != null ? "fixed" : "margin",
  );
  const [margin, setMargin] = useState(p.marginPct != null ? String(p.marginPct) : "");
  const [fixed, setFixed] = useState(p.fixedPrice != null ? String(p.fixedPrice) : "");

  const offers = cost != null ? [{ cost, suggested: suggestedPrice }] : [];
  const marginNum = /^\d{1,3}$/.test(margin) ? Number(margin) : null;
  const fixedNum = /^\d{1,9}$/.test(fixed.replace(/\./g, ""))
    ? Number(fixed.replace(/\./g, ""))
    : null;
  const price =
    pricing === "fixed"
      ? fixedNum
      : priceFor({ offers, category, marginPct: marginNum, fixedPrice: null }, rules);
  const profit = price != null ? profitBreakdown(price, offers) : null;
  const belowMin = price != null && minPrice != null && price < minPrice;
  const err = state.errors ?? {};
  const categoryMargin = marginPctFor(category, null, rules);

  // Sin `<form action>`: React 19 resetea el formulario después de la acción y los campos
  // volvían a los valores con los que se abrió la ficha (el segundo "Guardar" pisaba el cambio).
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={p.id} />

      <section className="p-card">
        <label className="p-label">
          Nombre en la tienda
          <input className="p-input" name="name" defaultValue={p.name} maxLength={120} required />
          {err.name ? <span className="p-error">{err.name}</span> : null}
        </label>
        <label className="p-label">
          Descripción
          <textarea
            className="p-textarea"
            name="description"
            defaultValue={p.description}
            maxLength={2000}
          />
          {err.description ? <span className="p-error">{err.description}</span> : null}
        </label>
        <label className="p-label">
          Categoría
          <select
            className="p-select"
            name="category"
            value={categories.some((c) => c.slug === category) ? category : ""}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="" disabled>
              Elegí una categoría
            </option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          {suggested && suggested !== category ? (
            <button
              type="button"
              className="p-hint text-left underline"
              onClick={() => setCategory(suggested)}
            >
              Sugerida: {categories.find((c) => c.slug === suggested)?.name}
            </button>
          ) : null}
          {err.category ? <span className="p-error">{err.category}</span> : null}
        </label>
      </section>

      <section className="p-card" aria-label="Precio">
        <div className="flex gap-2" role="radiogroup" aria-label="Cómo se calcula el precio">
          <label className="p-chip" aria-pressed={pricing === "margin"}>
            <input
              type="radio"
              name="pricing"
              value="margin"
              className="sr-only"
              checked={pricing === "margin"}
              onChange={() => setPricing("margin")}
            />
            Por margen
          </label>
          <label className="p-chip" aria-pressed={pricing === "fixed"}>
            <input
              type="radio"
              name="pricing"
              value="fixed"
              className="sr-only"
              checked={pricing === "fixed"}
              onChange={() => setPricing("fixed")}
            />
            Precio fijo
          </label>
        </div>

        {pricing === "margin" ? (
          <label className="p-label">
            Margen sobre el costo (%)
            <input
              className="p-input"
              name="marginPct"
              inputMode="numeric"
              placeholder={`${categoryMargin} (el de la categoría)`}
              value={margin}
              onChange={(e) => setMargin(e.target.value)}
            />
            <span className="p-hint">
              Vacío = el de la categoría ({categoryMargin} %). Se suma el {fees.mpFeePct} % de MP.
              {suggestedPrice
                ? ` Nunca queda debajo del sugerido de SM (${formatMoney(suggestedPrice)}); se redondea a …90.`
                : " Se redondea a …90."}
            </span>
            {err.marginPct ? <span className="p-error">{err.marginPct}</span> : null}
          </label>
        ) : (
          <label className="p-label">
            Precio de lista
            <input
              className="p-input"
              name="fixedPrice"
              inputMode="numeric"
              placeholder="8990"
              value={fixed}
              onChange={(e) => setFixed(e.target.value)}
            />
            <span className="p-hint">
              Queda fijo: si cambian los márgenes o el costo, no se mueve.
            </span>
            {err.fixedPrice ? <span className="p-error">{err.fixedPrice}</span> : null}
          </label>
        )}
        {/* El modo que no se usa viaja vacío: el servidor guarda uno solo. */}
        {pricing === "margin" ? (
          <input type="hidden" name="fixedPrice" value="" />
        ) : (
          <input type="hidden" name="marginPct" value="" />
        )}

        <div className="m-row">
          <span className="m-row-k">Precio de lista</span>
          <strong>{price != null ? formatMoney(price) : "—"}</strong>
        </div>
        {profit ? (
          <>
            <div className="m-row">
              <span className="m-row-k">Ganás con tarjeta</span>
              <span>{formatMoney(profit.card)}</span>
            </div>
            <div className="m-row">
              <span className="m-row-k">Ganás con transferencia</span>
              <span>{formatMoney(profit.transfer)}</span>
            </div>
            <div className="m-row">
              <span className="m-row-k">
                Si sale solo por dropship (− {formatMoney(fees.smDropshipFee)} de SM)
              </span>
              <span>{formatMoney(profit.dropship)}</span>
            </div>
          </>
        ) : null}
        {belowMin ? (
          <p className="p-error">
            Con ese precio perdés plata: el mínimo es {formatMoney(minPrice!)}.
          </p>
        ) : null}
      </section>

      <section className="p-card">
        <label className="flex items-center gap-3">
          <input
            className="p-check"
            type="checkbox"
            name="published"
            defaultChecked={p.published}
          />
          Publicado en la tienda
        </label>
        <label className="flex items-center gap-3">
          <input className="p-check" type="checkbox" name="featured" defaultChecked={p.featured} />
          Destacado en la home (&ldquo;lo más elegido&rdquo;; solo se ve si tiene stock)
        </label>
        <label className="flex items-center gap-3">
          <input
            className="p-check"
            type="checkbox"
            name="isConsumable"
            defaultChecked={p.isConsumable}
          />
          Consumible (gel, aceite…): se sugiere como complemento
        </label>
      </section>

      {err.form ? (
        <p className="p-error" role="alert">
          {err.form}
        </p>
      ) : null}
      {state.ok ? (
        <p className="p-card" role="status">
          Guardado. Precio: {formatMoney(state.price ?? 0)}. La tienda ya lo muestra.
        </p>
      ) : null}
      <button className="p-btn" type="submit" disabled={pending || belowMin}>
        {pending ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}
