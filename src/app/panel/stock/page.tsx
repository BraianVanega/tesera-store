import Link from "next/link";
import { Suspense } from "react";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { db } from "@/lib/db";
import { listStock, type StockRow } from "@/lib/panel/stock";
import { parseStockFilters, type StockFilters } from "@/lib/panel/stock-forms";
import { requirePanelPage } from "@/lib/panel/session";
import { formatMoney, pluralize } from "@/lib/shop/format";
import { stockAction } from "./actions";

/**
 * Stock propio (docs/08), en lista: en mano, costo de la última compra, costo de lista de SM y
 * precio de venta (los costos solo los ve OWNER). Al tocar un producto se abren sus acciones:
 * entrada y conteo (OWNER y OPERATOR) y venta manual (solo OWNER). Las compras con su Nota de
 * Pedido se cargan en Costos. No se vende en la tienda: todo sale por dropship (Brai, 08/12).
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

function href(f: StockFilters, sel?: string) {
  const sp = new URLSearchParams();
  if (f.ver !== "con") sp.set("ver", f.ver);
  if (f.q) sp.set("q", f.q);
  if (sel) sp.set("sel", sel);
  const s = sp.toString();
  return `/panel/stock${s ? `?${s}` : ""}`;
}

async function Stock({ searchParams }: PageProps<"/panel/stock">) {
  const user = await requirePanelPage("OPERATOR");
  const owner = user.role === "OWNER";
  const sp = await searchParams;
  const f = parseStockFilters(sp);
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 300) : null;
  const selId = typeof sp.sel === "string" ? sp.sel.slice(0, 40) : null;
  const rows = await listStock(db(), f);
  const sel = rows.find((r) => r.id === selId) ?? null;
  const units = rows.reduce((a, r) => a + r.quantity, 0);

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
            href={href({ ...f, ver: "con" })}
            aria-current={f.ver === "con" ? "page" : undefined}
          >
            Stock propio
          </Link>
          <Link
            className="p-chip"
            href={href({ ...f, ver: "todos" })}
            aria-current={f.ver === "todos" ? "page" : undefined}
          >
            Sumar otro producto
          </Link>
          {owner ? (
            <Link className="p-chip" href="/panel/costos">
              Cargar compra (PDF de SM)
            </Link>
          ) : null}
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

        {sel ? <Actions row={sel} f={f} owner={owner} /> : null}

        <p className="p-hint">
          {pluralize(rows.length, "producto", "productos")}
          {f.ver === "con" ? ` · ${pluralize(units, "unidad", "unidades")}` : ""} · tocá un producto
          para cargar entrada, conteo o venta
        </p>

        {rows.length ? (
          <div className="p-table-wrap">
            <table className="p-table">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col" className="num">
                    En mano
                  </th>
                  {owner ? (
                    <>
                      <th scope="col" className="num">
                        Últ. compra
                      </th>
                      <th scope="col" className="num">
                        Costo lista SM
                      </th>
                    </>
                  ) : null}
                  <th scope="col" className="num">
                    Precio venta
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-changed={r.id === sel?.id ? "" : undefined}>
                    <td>
                      <Link href={`${href(f, r.id)}#acciones`}>{r.name}</Link>
                    </td>
                    <td className="num">
                      <strong>{r.quantity}</strong>
                    </td>
                    {owner ? (
                      <>
                        <td className="num">
                          {r.lastCost !== null ? formatMoney(r.lastCost) : "—"}
                        </td>
                        <td className="num">
                          {r.listCost !== null ? formatMoney(r.listCost) : "—"}
                        </td>
                      </>
                    ) : null}
                    <td className="num">{formatMoney(r.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-card">
            {f.ver === "con"
              ? "Todavía no hay stock propio cargado. Tocá «Sumar otro producto» o cargá una compra en Costos."
              : "No hay productos con ese nombre."}
          </p>
        )}
      </main>
      <PanelTabs current="stock" owner={owner} />
    </>
  );
}

/** Entrada, conteo y venta del producto elegido. */
function Actions({ row: r, f, owner }: { row: StockRow; f: StockFilters; owner: boolean }) {
  const keep = (
    <>
      {f.q ? <input type="hidden" name="q" value={f.q} /> : null}
      <input type="hidden" name="ver" value={f.ver} />
      <input type="hidden" name="productId" value={r.id} />
    </>
  );
  return (
    <section id="acciones" className="p-card" aria-labelledby="h-sel" style={{ gap: 8 }}>
      <div className="m-row">
        <h2 id="h-sel" className="p-section">
          {r.name}
        </h2>
        <Link className="p-chip" href={href(f)} aria-label="Cerrar">
          ✕
        </Link>
      </div>
      <p className="p-hint">
        {r.quantity} en mano
        {owner && r.lastCost !== null ? ` · última compra ${formatMoney(r.lastCost)}` : ""}
        {owner && r.listCost !== null ? ` · lista SM ${formatMoney(r.listCost)}` : ""} · precio{" "}
        {formatMoney(r.price)}
      </p>
      <details>
        <summary className="p-chip" style={{ display: "inline-flex" }}>
          Entrada
        </summary>
        <form className="flex flex-col gap-2 pt-2" action={stockAction}>
          <input type="hidden" name="kind" value="in" />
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
        <details open>
          <summary className="p-chip" style={{ display: "inline-flex" }}>
            Venta
          </summary>
          <form className="flex flex-col gap-2 pt-2" action={stockAction}>
            <input type="hidden" name="kind" value="sale" />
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
    </section>
  );
}
