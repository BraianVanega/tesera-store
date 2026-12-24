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

type Line = { key: number; productId: string; quantity: string; price: string };

/** "$ 39.000" → 39000; cualquier otra cosa → 0 (solo para el total en pantalla). */
const pesos = (v: string) => {
  const n = Number(v.replace(/^\$\s*/, "").replace(/\./g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/**
 * Nueva venta del stock propio (Ventas, solo OWNER; Brai, 23/12): uno o más productos al mismo
 * cliente. Al elegir un producto se completa su precio de venta; se puede cambiar por lo que se
 * cobró. Cliente: consumidor final, uno de la lista o uno nuevo. El servidor valida todo.
 */
export function NewSaleForm({
  products,
  clients,
  today,
}: {
  products: Option[];
  clients: { id: string; name: string }[];
  today: string;
}) {
  const [lines, setLines] = useState<Line[]>([{ key: 0, productId: "", quantity: "1", price: "" }]);
  const [client, setClient] = useState("cf");
  const [shipping, setShipping] = useState("");

  if (!products.length) {
    return <p className="p-hint">No hay stock propio con unidades. Cargá una compra en Costos.</p>;
  }
  const update = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const chosen = new Set(lines.map((l) => l.productId));
  const total =
    lines.reduce((a, l) => a + pesos(l.price) * (Number(l.quantity) || 0), 0) + pesos(shipping);

  return (
    <form action={newManualSaleAction} className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-3" aria-label="Productos">
        {lines.map((l, i) => {
          const sel = products.find((p) => p.id === l.productId);
          return (
            <div key={l.key} className="flex flex-col gap-2" data-line>
              <label className="p-label">
                {lines.length > 1 ? `Producto ${i + 1}` : "Producto"}
                <select
                  className="p-select"
                  name="productId"
                  value={l.productId}
                  required
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    update(l.key, { productId: e.target.value, price: p ? String(p.price) : "" });
                  }}
                >
                  <option value="" disabled>
                    Elegí un producto
                  </option>
                  {products.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={p.id !== l.productId && chosen.has(p.id)}
                    >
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
              <div className="flex items-end gap-2">
                <label className="p-label" style={{ flex: 1 }}>
                  Unidades
                  <input
                    className="p-input"
                    name="quantity"
                    inputMode="numeric"
                    value={l.quantity}
                    onChange={(e) => update(l.key, { quantity: e.target.value })}
                    required
                  />
                </label>
                <label className="p-label" style={{ flex: 2 }}>
                  Cobrado por unidad
                  <input
                    className="p-input"
                    name="unitPrice"
                    inputMode="numeric"
                    value={l.price}
                    onChange={(e) => update(l.key, { price: e.target.value })}
                    required
                  />
                </label>
                {lines.length > 1 ? (
                  <button
                    type="button"
                    className="p-btn-sec"
                    aria-label={`Quitar producto ${i + 1}`}
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  >
                    ✕
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
        {lines.length < Math.min(products.length, 30) ? (
          <button
            type="button"
            className="p-chip"
            style={{ alignSelf: "flex-start" }}
            onClick={() =>
              setLines((ls) => [
                ...ls,
                {
                  key: Math.max(...ls.map((x) => x.key)) + 1,
                  productId: "",
                  quantity: "1",
                  price: "",
                },
              ])
            }
          >
            + Agregar producto
          </button>
        ) : null}
      </fieldset>

      <label className="p-label">
        Cliente
        <select
          className="p-select"
          name="client"
          value={client}
          onChange={(e) => setClient(e.target.value)}
        >
          <option value="cf">Consumidor final</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="new">+ Nuevo cliente</option>
        </select>
      </label>
      {client === "new" ? (
        <div className="flex gap-2">
          <label className="p-label" style={{ flex: 3 }}>
            Nombre o apodo
            <input
              className="p-input"
              name="clientName"
              placeholder="Ej. Marta – MdP"
              required
              maxLength={60}
            />
          </label>
          <label className="p-label" style={{ flex: 2 }}>
            Teléfono (opcional)
            <input className="p-input" name="clientPhone" inputMode="tel" maxLength={20} />
          </label>
        </div>
      ) : null}

      <div className="flex gap-2">
        <label className="p-label" style={{ flex: 1 }}>
          Envío cobrado
          <input
            className="p-input"
            name="shipping"
            inputMode="numeric"
            placeholder="0"
            value={shipping}
            onChange={(e) => setShipping(e.target.value)}
          />
        </label>
        <label className="p-label" style={{ flex: 1 }}>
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
      </div>
      <input
        className="p-input"
        name="note"
        placeholder="Nota (opcional, sin nombres ni teléfonos)"
      />
      <div className="m-row">
        <span>Total cobrado</span>
        <strong>{formatMoney(total)}</strong>
      </div>
      <button className="p-btn" type="submit">
        Registrar venta
      </button>
    </form>
  );
}
