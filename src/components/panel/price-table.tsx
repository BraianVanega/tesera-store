"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { pricesAction, type PricesState } from "@/app/panel/catalogo/actions";
import { effectiveMarginPct, parseFixedPrice, profitBreakdown } from "@/lib/catalog/curate";
import { formatMoney } from "@/lib/shop/format";

export type PriceRow = {
  id: string;
  name: string;
  sku: string | null;
  price: number;
  fixed: boolean;
  cost: number | null;
  minPrice: number | null;
};

type Margin = { pct: number; profit: number } | null;

/** Margen sobre el costo (ya sin la comisión de MP) y lo que se gana con tarjeta. */
function marginOf(price: number, cost: number | null): Margin {
  if (cost == null) return null;
  const offers = [{ cost }];
  const pct = effectiveMarginPct(price, offers);
  const profit = profitBreakdown(price, offers);
  return pct == null || !profit ? null : { pct, profit: profit.card };
}

const pctFmt = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

function MarginCell({ m, vs }: { m: Margin; vs?: Margin }) {
  if (!m) return <span className="p-hint">sin costo</span>;
  const cls = vs ? (m.profit > vs.profit ? "p-up" : m.profit < vs.profit ? "p-down" : "") : "";
  const arrow = vs ? (m.profit > vs.profit ? "▲ " : m.profit < vs.profit ? "▼ " : "") : "";
  return (
    <span className="flex flex-col items-end">
      <span className={cls}>
        {arrow}
        {pctFmt.format(m.pct)} %
      </span>
      <span className="p-hint">{formatMoney(m.profit)}</span>
    </span>
  );
}

/**
 * Tabla de precios: precio actual, precio nuevo (input) y margen actual vs. nuevo, en % y $.
 * El cálculo en vivo usa las mismas funciones puras que el servidor, que vuelve a validar todo
 * (mínimo incluido) al guardar. Sin `<form action>`: React vaciaría los precios escritos.
 */
export function PriceTable({ rows }: { rows: PriceRow[] }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [state, action, pending] = useActionState<PricesState, FormData>(async (prev, data) => {
    const r = await pricesAction(prev, data);
    // Los guardados se vacían (la fila ya trae el precio nuevo); los que fallaron quedan.
    setValues((v) => {
      const next = { ...v };
      for (const id of r.saved ?? []) delete next[id];
      return next;
    });
    return r;
  }, {});

  const view = rows.map((r) => {
    const raw = values[r.id] ?? "";
    const parsed = raw.trim() ? parseFixedPrice(raw) : undefined;
    const next = typeof parsed === "number" && parsed !== r.price ? parsed : null;
    const error = !raw.trim()
      ? null
      : parsed == null
        ? "Precio inválido"
        : r.minPrice != null && parsed < r.minPrice
          ? `Mínimo ${formatMoney(r.minPrice)}`
          : null;
    return { r, raw, next, error, now: marginOf(r.price, r.cost) };
  });
  const changes = view.filter((v) => v.next != null && !v.error).length;
  const invalid = view.some((v) => v.error);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (invalid || !changes) return;
    const data = new FormData();
    for (const v of view) if (v.next != null) data.set(`p:${v.r.id}`, String(v.next));
    startTransition(() => action(data));
  }

  const serverErrors = state.errors ?? {};
  const saved = state.saved?.length ?? 0;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="p-table-wrap">
        <table className="p-table">
          <thead>
            <tr>
              <th scope="col">Producto</th>
              <th scope="col" className="num p-wide">
                Precio actual
              </th>
              <th scope="col" className="num">
                Precio nuevo
              </th>
              <th scope="col" className="num">
                <span className="p-wide">Margen actual</span>
                <span className="p-narrow">Ahora</span>
              </th>
              <th scope="col" className="num">
                <span className="p-wide">Margen nuevo</span>
                <span className="p-narrow">Nuevo</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {view.map(({ r, raw, next, error, now }) => {
              const err = error ?? serverErrors[r.id];
              return (
                <tr key={r.id} data-changed={next != null ? "" : undefined}>
                  <td>
                    <Link href={`/panel/catalogo/${r.id}`} className="flex min-w-0 flex-col">
                      <span className="line-clamp-2 font-semibold">{r.name}</span>
                      <span className="p-hint truncate">{r.sku ?? "sin SKU"}</span>
                      {/* En el celular el precio actual va acá (su columna se oculta). */}
                      <span className="p-narrow text-sm">
                        {formatMoney(r.price)}
                        {r.fixed ? " · fijo" : ""}
                      </span>
                    </Link>
                  </td>
                  <td className="num p-wide">
                    {formatMoney(r.price)}
                    {r.fixed ? (
                      <>
                        {" "}
                        <span className="p-badge">fijo</span>
                      </>
                    ) : null}
                  </td>
                  <td className="num">
                    <input
                      className="p-input"
                      inputMode="numeric"
                      name={`p:${r.id}`}
                      aria-label={`Precio nuevo de ${r.name}`}
                      aria-invalid={err ? true : undefined}
                      placeholder={String(r.price)}
                      value={raw}
                      onChange={(e) => setValues((v) => ({ ...v, [r.id]: e.target.value }))}
                    />
                    {err ? <span className="p-error block pt-1">{err}</span> : null}
                  </td>
                  <td className="num">
                    <MarginCell m={now} />
                  </td>
                  <td className="num">
                    {next != null && !error ? (
                      <MarginCell m={marginOf(next, r.cost)} vs={now} />
                    ) : (
                      <span className="p-hint">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="p-bulk">
        <button className="p-btn" type="submit" disabled={pending || invalid || !changes}>
          {pending
            ? "Guardando…"
            : changes === 1
              ? "Guardar 1 precio"
              : `Guardar ${changes} precios`}
        </button>
        {changes ? (
          <button className="p-btn-sec" type="button" onClick={() => setValues({})}>
            Descartar
          </button>
        ) : null}
        <span className="p-hint" role="status">
          {invalid
            ? "Corregí las filas marcadas para guardar."
            : serverErrors.form
              ? serverErrors.form
              : saved
                ? `Listo: ${saved === 1 ? "1 precio guardado" : `${saved} precios guardados`}.`
                : ""}
        </span>
      </div>
    </form>
  );
}
