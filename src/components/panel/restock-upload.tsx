"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { restockAction, type RestockState } from "@/app/panel/costos/restock-actions";
import { formatMoney, pluralize } from "@/lib/shop/format";

/**
 * Cargar compra desde la Nota de Pedido de SM (docs/12): elegís el PDF, ponés el envío que
 * pagaste y tocás "Ver compra"; si está bien, "Cargar al stock". El cálculo lo hace el servidor.
 */
export function RestockUpload() {
  const [state, action, pending] = useActionState<RestockState, FormData>(restockAction, {});
  const [intent, setIntent] = useState<"preview" | "confirm">("preview");
  // Si cambia el PDF o el envío, la vista previa queda vieja: hay que volver a verla.
  const [stale, setStale] = useState(false);
  const p = state.preview;

  // Sin `<form action>`: React 19 vacía el formulario después de la acción y se perdería el PDF.
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(e.currentTarget, submitter);
    setIntent(data.get("intent") === "confirm" ? "confirm" : "preview");
    setStale(false);
    startTransition(() => action(data));
  }
  const reset = () => setStale(true);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <label className="p-label">
        Nota de Pedido de SM (PDF)
        <input
          className="p-input"
          type="file"
          name="pdf"
          accept="application/pdf,.pdf"
          required
          onChange={reset}
        />
      </label>
      <label className="p-label">
        Envío de esta compra
        <input
          className="p-input"
          name="shipping"
          inputMode="numeric"
          placeholder="Ej. 15000 (opcional, lo podés cargar después)"
          onChange={reset}
        />
        <span className="p-hint">
          Se reparte entre los productos según su valor y sube su costo por unidad.
        </span>
      </label>

      {state.error ? (
        <p className="p-error" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.done ? (
        <p className="p-card" role="status">
          {state.done} <Link href="/panel/stock">Ver el stock</Link>
        </p>
      ) : null}

      {p && !state.done ? (
        <>
          <p className="p-hint">
            NP {p.supplierRef}
            {p.issuedAt ? ` · ${p.issuedAt.split("-").reverse().join("/")}` : ""} ·{" "}
            {pluralize(p.lines.length, "producto", "productos")} ·{" "}
            {pluralize(p.units, "unidad", "unidades")} · neto {formatMoney(Math.round(p.net))}
            {p.shipping ? ` + envío ${formatMoney(p.shipping)}` : ""}
            {p.paymentTerms ? ` · ${p.paymentTerms.toLowerCase()}` : ""}
          </p>
          {p.alreadyLoaded ? <p className="p-error">Esta Nota de Pedido ya está cargada.</p> : null}
          {state.warnings?.length ? (
            <ul className="p-error">
              {state.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
          <div className="p-table-wrap">
            <table className="p-table">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col" className="num">
                    Cant.
                  </th>
                  <th scope="col" className="num p-wide">
                    Lista SM
                  </th>
                  <th scope="col" className="num p-wide">
                    Bonif.
                  </th>
                  <th scope="col" className="num">
                    Pagaste c/u
                  </th>
                  <th scope="col" className="num">
                    {p.shipping ? "Con envío" : "Costo c/u"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l) => (
                  <tr key={l.code + l.description}>
                    <td>
                      {l.productName ?? l.description}
                      <span className="p-hint" style={{ display: "block" }}>
                        {l.code}
                        {l.productId
                          ? l.inHand
                            ? ` · tenés ${l.inHand}`
                            : ""
                          : " · nuevo (se crea sin publicar)"}
                      </span>
                    </td>
                    <td className="num">{l.qty}</td>
                    <td className="num p-wide">{formatMoney(Math.round(l.listPrice))}</td>
                    <td className="num p-wide">{l.discountPct} %</td>
                    <td className="num">{formatMoney(Math.round(l.netUnitCost))}</td>
                    <td className="num">
                      <strong>{formatMoney(l.unitCost)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.warnings?.length ? (
            <label className="flex items-center gap-3">
              <input className="p-check" type="checkbox" name="force" /> Cargar igual (revisé la
              Nota de Pedido)
            </label>
          ) : null}
        </>
      ) : null}

      <div className="flex gap-2">
        <button
          className="p-btn-sec"
          type="submit"
          name="intent"
          value="preview"
          disabled={pending}
        >
          {pending && intent === "preview" ? "Leyendo…" : "Ver compra"}
        </button>
        {p && !p.alreadyLoaded && !state.done && !stale ? (
          <button className="p-btn" type="submit" name="intent" value="confirm" disabled={pending}>
            {pending && intent === "confirm" ? "Cargando…" : "Cargar al stock"}
          </button>
        ) : null}
      </div>
    </form>
  );
}
