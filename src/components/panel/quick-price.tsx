"use client";

import { startTransition, useActionState, useState, type KeyboardEvent } from "react";
import { quickPriceAction, type SaveState } from "@/app/panel/catalogo/actions";
import { priceFor, profitBreakdown, type PricingRules } from "@/lib/catalog/curate";
import { marginPctFor } from "@/lib/domain/pricing";
import { formatMoney } from "@/lib/shop/format";

type Props = {
  id: string;
  name: string;
  category: string;
  price: number;
  marginPct: number | null;
  fixedPrice: number | null;
  cost: number | null;
  minPrice: number | null;
  profit: number | null;
  rules: PricingRules;
};

/**
 * Precio editable desde la lista del catálogo, sin entrar a la ficha. Vive dentro del formulario
 * de acciones masivas: por eso no es un `<form>` y sus campos no tienen `name` (no viajan con
 * "Aplicar"). El cálculo en vivo usa las mismas funciones puras que el servidor, que vuelve a
 * validar todo (mínimo incluido) al guardar.
 */
export function QuickPrice(p: Props) {
  const [open, setOpen] = useState(false);
  // Guardado bien: se cierra (la fila ya viene con el precio nuevo del servidor).
  const [state, action, pending] = useActionState<SaveState, FormData>(async (prev, data) => {
    const r = await quickPriceAction(prev, data);
    if (r.ok) setOpen(false);
    return r;
  }, {});
  const [pricing, setPricing] = useState<"margin" | "fixed">(
    p.fixedPrice != null ? "fixed" : "margin",
  );
  const [margin, setMargin] = useState(p.marginPct != null ? String(p.marginPct) : "");
  const [fixed, setFixed] = useState(p.fixedPrice != null ? String(p.fixedPrice) : "");

  const offers = p.cost != null ? [{ cost: p.cost }] : [];
  const marginNum = /^\d{1,3}$/.test(margin) ? Number(margin) : null;
  const fixedNum = /^\d{1,9}$/.test(fixed.replace(/\./g, ""))
    ? Number(fixed.replace(/\./g, ""))
    : null;
  const price =
    pricing === "fixed"
      ? fixedNum
      : priceFor({ offers, category: p.category, marginPct: marginNum, fixedPrice: null }, p.rules);
  const profit = price != null ? profitBreakdown(price, offers) : null;
  const belowMin = price != null && p.minPrice != null && price < p.minPrice;
  const categoryMargin = marginPctFor(p.category, null, p.rules);
  const err = state.errors ?? {};
  const serverError = err.marginPct ?? err.fixedPrice ?? err.form;

  function save() {
    const data = new FormData();
    data.set("id", p.id);
    data.set("pricing", pricing);
    data.set("marginPct", pricing === "margin" ? margin : "");
    data.set("fixedPrice", pricing === "fixed" ? fixed : "");
    startTransition(() => action(data));
  }

  // Enter guarda este precio (y no envía el formulario de acciones masivas); Escape cancela.
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!belowMin) save();
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="p-price-btn"
        onClick={() => setOpen(true)}
        aria-label={`Cambiar el precio de ${p.name}: ${formatMoney(p.price)}`}
      >
        <strong>{formatMoney(p.price)}</strong>
        {p.fixedPrice != null ? <span className="p-badge">fijo</span> : null}
        {p.profit != null ? <span className="p-hint">· ganás {formatMoney(p.profit)}</span> : null}
        <span aria-hidden="true">✎</span>
      </button>
    );
  }

  const inputId = `qp-${p.id}`;
  return (
    <div className="p-quick" role="group" aria-label={`Precio de ${p.name}`}>
      <div className="flex gap-2" role="group" aria-label="Cómo se calcula el precio">
        <button
          type="button"
          aria-pressed={pricing === "margin"}
          className="p-chip"
          onClick={() => setPricing("margin")}
        >
          Margen %
        </button>
        <button
          type="button"
          aria-pressed={pricing === "fixed"}
          className="p-chip"
          onClick={() => setPricing("fixed")}
        >
          Precio fijo
        </button>
      </div>

      <label className="p-label" htmlFor={inputId}>
        {pricing === "margin" ? "Margen sobre el costo (%)" : "Precio de lista"}
      </label>
      <input
        id={inputId}
        className="p-input"
        inputMode="numeric"
        autoFocus
        placeholder={pricing === "margin" ? `${categoryMargin} (el de la categoría)` : "8990"}
        value={pricing === "margin" ? margin : fixed}
        onChange={(e) => (pricing === "margin" ? setMargin : setFixed)(e.target.value)}
        onKeyDown={onKey}
      />

      <p className="p-hint">
        {price != null ? (
          <>
            Queda en <strong className="text-text">{formatMoney(price)}</strong>
            {profit
              ? ` · ganás ${formatMoney(profit.card)} con tarjeta, ${formatMoney(profit.transfer)} con transferencia`
              : ""}
          </>
        ) : pricing === "margin" && p.cost == null ? (
          "Sin costo de SM: usá precio fijo."
        ) : (
          "Escribí un número."
        )}
      </p>
      {belowMin ? (
        <p className="p-error">
          Con ese precio perdés plata: el mínimo es {formatMoney(p.minPrice!)}.
        </p>
      ) : serverError ? (
        <p className="p-error" role="alert">
          {serverError}
        </p>
      ) : null}

      <div className="flex gap-2">
        <button
          type="button"
          className="p-btn"
          onClick={save}
          disabled={pending || belowMin || price == null}
        >
          {pending ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" className="p-btn-sec" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
