import Link from "next/link";
import { Suspense } from "react";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { db } from "@/lib/db";
import { listStock } from "@/lib/panel/stock";
import { parseStockFilters } from "@/lib/panel/stock-forms";
import { requirePanelPage } from "@/lib/panel/session";
import { formatMoney, pluralize } from "@/lib/shop/format";
import { stockAction } from "./actions";

/**
 * Stock propio (docs/08): entradas y conteos (OWNER y OPERATOR) y ventas manuales (solo OWNER).
 * No se vende en la tienda: todo sale por dropship (Brai, 08/12).
 */
export default function StockPage(props: PageProps<"/panel/stock">) {
  return (
    <>
      <PanelTop />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Stock {...props} />
      </Suspense>
    </>
  );
}

async function Stock({ searchParams }: PageProps<"/panel/stock">) {
  const user = await requirePanelPage("OPERATOR");
  const owner = user.role === "OWNER";
  const sp = await searchParams;
  const f = parseStockFilters(sp);
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 300) : null;
  const rows = await listStock(db(), f);
  const units = rows.reduce((a, r) => a + r.quantity, 0);
  const keep = (
    <>
      {f.q ? <input type="hidden" name="q" value={f.q} /> : null}
      <input type="hidden" name="ver" value={f.ver} />
    </>
  );

  return (
    <>
      <main className="p-main">
        <h1 className="p-h1">stock</h1>
        {msg ? (
          <p className="p-card" role="status">
            {msg}
          </p>
        ) : null}

        <nav className="flex flex-wrap gap-2" aria-label="Qué ver">
          <Link
            className="p-chip"
            href={`/panel/stock${f.q ? `?q=${encodeURIComponent(f.q)}` : ""}`}
            aria-current={f.ver === "con" ? "page" : undefined}
          >
            Stock propio
          </Link>
          <Link
            className="p-chip"
            href={`/panel/stock?ver=todos${f.q ? `&q=${encodeURIComponent(f.q)}` : ""}`}
            aria-current={f.ver === "todos" ? "page" : undefined}
          >
            Sumar otro producto
          </Link>
        </nav>
        <form className="flex gap-2" action="/panel/stock">
          <input type="hidden" name="ver" value={f.ver} />
          <input
            className="p-input"
            type="search"
            name="q"
            defaultValue={f.q}
            placeholder="Buscar por nombre"
            aria-label="Buscar por nombre"
          />
          <button className="p-btn-sec" type="submit">
            Buscar
          </button>
        </form>
        <p className="p-hint">
          {pluralize(rows.length, "producto", "productos")}
          {f.ver === "con" ? ` · ${pluralize(units, "unidad", "unidades")}` : ""}
        </p>

        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.id} className="p-card" style={{ gap: 8 }}>
              <div className="m-row">
                <strong>{r.name}</strong>
                <strong aria-label={`${r.available} disponibles`}>{r.available}</strong>
              </div>
              <p className="p-hint">
                {r.quantity} en mano
                {r.reserved ? ` · ${r.reserved} reservadas por pedidos sin pagar` : ""}
                {owner && r.lastCost !== null ? ` · último costo ${formatMoney(r.lastCost)}` : ""}
              </p>
              <details>
                <summary className="p-chip" style={{ display: "inline-flex" }}>
                  Entrada
                </summary>
                <form className="flex flex-col gap-2 pt-2" action={stockAction}>
                  <input type="hidden" name="kind" value="in" />
                  <input type="hidden" name="productId" value={r.id} />
                  {keep}
                  <label className="p-label">
                    Unidades que llegaron
                    <input className="p-input" name="quantity" inputMode="numeric" required />
                  </label>
                  {owner ? (
                    <label className="p-label">
                      Costo por unidad (con envío prorrateado)
                      <input className="p-input" name="unitCost" inputMode="numeric" />
                    </label>
                  ) : null}
                  <input className="p-input" name="note" placeholder="Nota (opcional)" />
                  <button className="p-btn" type="submit">
                    Sumar al stock
                  </button>
                </form>
              </details>
              <details>
                <summary className="p-chip" style={{ display: "inline-flex" }}>
                  Contar
                </summary>
                <form className="flex flex-col gap-2 pt-2" action={stockAction}>
                  <input type="hidden" name="kind" value="count" />
                  <input type="hidden" name="productId" value={r.id} />
                  {keep}
                  <label className="p-label">
                    Cuántas hay en mano
                    <input
                      className="p-input"
                      name="count"
                      inputMode="numeric"
                      defaultValue={r.quantity}
                      required
                    />
                  </label>
                  <input
                    className="p-input"
                    name="note"
                    placeholder="Motivo (conteo, se rompió…)"
                    required
                  />
                  <button className="p-btn-sec" type="submit">
                    Guardar conteo
                  </button>
                </form>
              </details>
              {owner && r.quantity > 0 ? (
                <details>
                  <summary className="p-chip" style={{ display: "inline-flex" }}>
                    Venta
                  </summary>
                  <form className="flex flex-col gap-2 pt-2" action={stockAction}>
                    <input type="hidden" name="kind" value="sale" />
                    <input type="hidden" name="productId" value={r.id} />
                    {keep}
                    <label className="p-label">
                      Unidades vendidas
                      <input
                        className="p-input"
                        name="quantity"
                        inputMode="numeric"
                        defaultValue={1}
                        required
                      />
                    </label>
                    <label className="p-label">
                      Cobrado por unidad
                      <input
                        className="p-input"
                        name="unitPrice"
                        inputMode="numeric"
                        defaultValue={r.price}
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
                </details>
              ) : null}
            </li>
          ))}
        </ul>
        {!rows.length ? (
          <p className="p-card">
            {f.ver === "con"
              ? "Todavía no hay stock propio cargado. Tocá «Sumar otro producto»."
              : "No hay productos con ese nombre."}
          </p>
        ) : null}
      </main>
      <PanelTabs current="stock" owner={owner} />
    </>
  );
}
