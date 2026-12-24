"use client";

import { useState } from "react";
import { newManualSaleAction } from "@/app/panel/ventas/actions";
import { formatMoney } from "@/lib/shop/format";

type Option = {
  id: string;
  name: string;
  quantity: number;
  price: number;
  lastCost: number | null;
};

/**
 * Nueva venta del stock propio (Ventas, solo OWNER). Al elegir el producto se completa el precio
 * de venta; se puede cambiar por lo que se cobró de verdad.
 */
export function NewSaleForm({ products, today }: { products: Option[]; today: string }) {
  const [id, setId] = useState("");
  const [price, setPrice] = useState("");
  const sel = products.find((p) => p.id === id);

  if (!products.length) {
    return <p className="p-hint">No hay stock propio con unidades. Cargá una compra en Costos.</p>;
  }
  return (
    <form action={newManualSaleAction} className="flex flex-col gap-2">
      <label className="p-label">
        Producto
        <select
          className="p-select"
          name="productId"
          value={id}
          required
          onChange={(e) => {
            setId(e.target.value);
            const p = products.find((x) => x.id === e.target.value);
            setPrice(p ? String(p.price) : "");
          }}
        >
          <option value="" disabled>
            Elegí un producto
          </option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · quedan {p.quantity}
            </option>
          ))}
        </select>
        {sel ? (
          <span className="p-hint">
            Precio de venta {formatMoney(sel.price)}
            {sel.lastCost !== null
              ? ` · costo ${formatMoney(sel.lastCost)}`
              : " · sin costo cargado"}
          </span>
        ) : null}
      </label>
      <div className="flex gap-2">
        <label className="p-label" style={{ flex: 1 }}>
          Unidades
          <input
            className="p-input"
            name="quantity"
            inputMode="numeric"
            defaultValue={1}
            required
          />
        </label>
        <label className="p-label" style={{ flex: 2 }}>
          Cobrado por unidad
          <input
            className="p-input"
            name="unitPrice"
            inputMode="numeric"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </label>
      </div>
      <label className="p-label">
        Fecha
        <input
          className="p-input"
          type="date"
          name="soldAt"
          defaultValue={today}
          max={today}
          required
        />
      </label>
      <input
        className="p-input"
        name="note"
        placeholder="Nota (opcional, sin nombres ni teléfonos)"
      />
      <button className="p-btn" type="submit">
        Registrar venta
      </button>
    </form>
  );
}
