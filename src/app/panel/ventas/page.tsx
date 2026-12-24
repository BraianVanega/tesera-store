import Link from "next/link";
import { Suspense } from "react";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { db } from "@/lib/db";
import { PAYMENT_LABEL, ZONE_LABEL, shortDate } from "@/lib/panel/order-forms";
import { expenseLabel } from "@/lib/panel/costs-forms";
import { manualClients, monthSales } from "@/lib/panel/sales";
import { monthKey, monthLabel, parseMonth, shiftMonth } from "@/lib/panel/sales-math";
import { requirePanelPage } from "@/lib/panel/session";
import { formatMoney, pluralize } from "@/lib/shop/format";
import { NewSaleForm } from "@/components/panel/new-sale-form";
import { todayInput } from "@/lib/panel/costs-forms";
import { listStock } from "@/lib/panel/stock";
import { voidManualSaleAction } from "../stock/actions";

/** Ventas de la tienda, ventas manuales y liquidación del mes (solo OWNER, docs/08 y docs/03). */
export default function SalesPage(props: PageProps<"/panel/ventas">) {
  return (
    <>
      <PanelTop />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Sales {...props} />
      </Suspense>
    </>
  );
}

/** Día de una venta manual: la hora no importa (se guarda al mediodía). */
const day = (d: Date) => shortDate(d).slice(0, 5);

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="m-row">
      <span className="m-row-k">{k}</span>
      {strong ? <strong>{v}</strong> : <span>{v}</span>}
    </div>
  );
}

async function Sales({ searchParams }: PageProps<"/panel/ventas">) {
  await requirePanelPage("OWNER");
  const sp = await searchParams;
  const month = parseMonth(sp.mes, new Date());
  const [s, stock, clients] = await Promise.all([
    monthSales(db(), month),
    listStock(db(), { q: "", ver: "con" }),
    manualClients(db()),
  ]);
  const forSale = stock
    .filter((r) => r.quantity > 0)
    .map(({ id, name, quantity, price, lastCost }) => ({ id, name, quantity, price, lastCost }));
  const st = s.settlement;
  const picked =
    typeof sp.venta === "string" ? s.manual.rows.find((m) => m.id === sp.venta) : undefined;
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 300) : null;

  return (
    <>
      <main className="p-main">
        <h1 className="p-h1">ventas</h1>
        {msg ? (
          <p className="p-card" role="status">
            {msg}
          </p>
        ) : null}
        <nav className="flex items-center justify-between" aria-label="Mes">
          <Link className="p-chip" href={`/panel/ventas?mes=${monthKey(shiftMonth(month, -1))}`}>
            ←
          </Link>
          <strong>{monthLabel(month)}</strong>
          <Link className="p-chip" href={`/panel/ventas?mes=${monthKey(shiftMonth(month, 1))}`}>
            →
          </Link>
        </nav>

        <div className="p-cols">
          <section className="p-card" aria-label="Resumen" style={{ gap: 6 }}>
            <Row k="Pedidos pagados en la tienda" v={String(s.rows.length)} />
            <Row k="Facturación" v={formatMoney(s.revenue)} />
            <Row k="Ganancia de ventas" v={formatMoney(s.profit)} strong />
            {s.unknown ? (
              <p className="p-urgent">
                {pluralize(s.unknown, "pedido", "pedidos")} sin costo cargado: no suman ganancia.
                Cargá el costo en Stock → Entrada.
              </p>
            ) : null}
          </section>

          <section className="p-card" aria-labelledby="h-liq" style={{ gap: 6 }}>
            <h2 id="h-liq" className="p-section">
              Liquidación
            </h2>
            {s.expenses.map((e) => (
              <Row key={e.id} k={expenseLabel(e)} v={formatMoney(-e.amount)} />
            ))}
            {!s.expenses.length ? <p className="p-hint">Sin gastos cargados este mes.</p> : null}
            <Row k="Ganancia neta" v={formatMoney(st.net)} strong />
            {s.sharePct > 0 ? (
              <>
                <Row k={`Eric (${s.sharePct} %)`} v={formatMoney(st.operator)} />
                <Row k="Brai, de la tienda" v={formatMoney(st.owner)} />
              </>
            ) : null}
            {s.manual.rows.length ? (
              <Row k="Ventas manuales" v={formatMoney(s.manual.profit)} />
            ) : null}
            <Row k="Para vos" v={formatMoney(s.ownerTotal)} strong />
            {st.missingForBreakEven ? (
              <p className="p-hint">
                Faltan {formatMoney(st.missingForBreakEven)} de ganancia para cubrir los costos
                fijos.
              </p>
            ) : null}
            <p className="p-hint">
              Estimado con los costos de cada pedido.{" "}
              <Link href={`/panel/costos?mes=${monthKey(month)}`}>Cargar gastos y fletes</Link>
            </p>
          </section>
        </div>

        <section className="flex flex-col gap-2" aria-labelledby="h-ped">
          <h2 id="h-ped" className="p-section">
            Pedidos de la tienda
          </h2>
          {s.rows.length ? (
            <div className="p-table-wrap">
              <table className="p-table" aria-labelledby="h-ped">
                <thead>
                  <tr>
                    <th scope="col">Pedido</th>
                    <th scope="col" className="p-wide">
                      Pago · zona
                    </th>
                    <th scope="col" className="num">
                      Total
                    </th>
                    <th scope="col" className="num">
                      Ganancia
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r) => (
                    <tr key={r.code}>
                      <td>
                        <Link className="p-big" href={`/panel/pedidos/${r.code}`}>
                          {r.code}
                        </Link>
                        <span className="p-sub">{shortDate(r.paidAt)}</span>
                      </td>
                      <td className="p-wide">
                        {PAYMENT_LABEL[r.paymentMethod]} · {ZONE_LABEL[r.zone]}
                      </td>
                      <td className="num p-big">{formatMoney(r.total)}</td>
                      <td className="num p-big">
                        {r.profit === null ? (
                          <span className="p-urgent">sin costo</span>
                        ) : (
                          formatMoney(r.profit)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-card">No hubo ventas pagadas este mes.</p>
          )}
        </section>

        <section className="flex flex-col gap-2" aria-labelledby="h-man">
          <h2 id="h-man" className="p-section">
            Ventas manuales (stock propio)
          </h2>
          {s.manual.rows.length ? (
            <div className="p-card" style={{ gap: 6 }}>
              <div className="p-kpis">
                <div className="p-kpi">
                  <span>Ventas</span>
                  <strong>{s.manual.rows.length}</strong>
                </div>
                <div className="p-kpi">
                  <span>Cobrado</span>
                  <strong>{formatMoney(s.manual.revenue)}</strong>
                </div>
                <div className="p-kpi">
                  <span>Ganancia</span>
                  <strong>{formatMoney(s.manual.profit)}</strong>
                </div>
              </div>
              {s.manual.shipping ? (
                <p className="p-hint">
                  Lo cobrado incluye {formatMoney(s.manual.shipping)} de envíos (no suman ganancia).
                </p>
              ) : null}
              {s.manual.unknown ? (
                <p className="p-urgent">
                  {pluralize(s.manual.unknown, "producto", "productos")} sin costo cargado: no suman
                  ganancia.
                </p>
              ) : null}
              <p className="p-hint">Aparte de la liquidación: no entran en el % del operador.</p>
            </div>
          ) : (
            <p className="p-hint">Todavía no hay ventas manuales este mes.</p>
          )}
          <details className="p-card" open={!s.manual.rows.length}>
            <summary className="p-chip" style={{ display: "inline-flex" }}>
              Nueva venta
            </summary>
            <div className="pt-2">
              <NewSaleForm
                products={forSale}
                clients={clients.map(({ id, name }) => ({ id, name }))}
                today={todayInput(new Date())}
              />
            </div>
          </details>
          {s.manual.rows.length ? (
            <div className="p-table-wrap">
              <table className="p-table" aria-label="Ventas manuales del mes">
                <thead>
                  <tr>
                    <th scope="col">Cliente</th>
                    <th scope="col" className="p-wide">
                      Productos
                    </th>
                    <th scope="col" className="num">
                      Cobrado
                    </th>
                    <th scope="col" className="num">
                      Ganancia
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.manual.rows.map((m) => {
                    const products = m.lines.map((l) => `${l.quantity} × ${l.product.name}`);
                    return (
                      <tr key={m.id} data-changed={m.id === picked?.id ? "" : undefined}>
                        <td>
                          <Link
                            className="p-big"
                            href={`/panel/ventas?mes=${monthKey(month)}&venta=${m.id}#venta`}
                          >
                            {m.client?.name ?? "Consumidor final"}
                          </Link>
                          <span className="p-sub">{day(m.soldAt)}</span>
                          <span className="p-sub p-narrow">
                            {m.lines.length === 1
                              ? products[0]
                              : pluralize(m.lines.length, "producto", "productos")}
                          </span>
                        </td>
                        <td className="p-wide">
                          {products.map((t, i) => (
                            <span key={i} style={{ display: "block" }}>
                              {t}
                            </span>
                          ))}
                          {m.note ? <span className="p-sub">{m.note}</span> : null}
                        </td>
                        <td className="num p-big">{formatMoney(m.total)}</td>
                        <td className="num p-big">
                          {m.unknown === m.lines.length ? (
                            <span className="p-urgent">sin costo</span>
                          ) : (
                            <>
                              {formatMoney(m.profit)}
                              {m.unknown ? (
                                <span className="p-sub p-urgent">falta costo</span>
                              ) : null}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
          {picked ? (
            <section id="venta" className="p-card" aria-labelledby="h-venta" style={{ gap: 6 }}>
              <div className="m-row">
                <h3 id="h-venta" className="p-section">
                  {picked.client?.name ?? "Consumidor final"} · {day(picked.soldAt)}
                </h3>
                <Link
                  className="p-chip"
                  href={`/panel/ventas?mes=${monthKey(month)}`}
                  aria-label="Cerrar"
                >
                  ✕
                </Link>
              </div>
              <div className="p-table-wrap">
                <table className="p-table" aria-label="Productos de la venta">
                  <thead>
                    <tr>
                      <th scope="col">Producto</th>
                      <th scope="col" className="num">
                        Cobrado
                      </th>
                      <th scope="col" className="num">
                        Costo
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {picked.lines.map((l, i) => (
                      <tr key={i}>
                        <td>
                          {l.quantity} × {l.product.name}
                          <span className="p-sub">{formatMoney(l.unitPrice)} c/u</span>
                        </td>
                        <td className="num">{formatMoney(l.unitPrice * l.quantity)}</td>
                        <td className="num">
                          {l.unitCost === null ? (
                            <span className="p-urgent">sin costo</span>
                          ) : (
                            formatMoney(l.unitCost * l.quantity)
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {picked.shipping ? <Row k="Envío cobrado" v={formatMoney(picked.shipping)} /> : null}
              <Row k="Total cobrado" v={formatMoney(picked.total)} strong />
              <Row k="Ganancia" v={formatMoney(picked.profit)} strong />
              {picked.note ? <p className="p-hint">{picked.note}</p> : null}
              <form action={voidManualSaleAction}>
                <input type="hidden" name="saleId" value={picked.id} />
                <input type="hidden" name="mes" value={monthKey(month)} />
                <button className="p-btn-sec" type="submit">
                  Anular venta
                </button>
              </form>
            </section>
          ) : null}
          {clients.length ? (
            <details className="p-card" style={{ gap: 6 }}>
              <summary className="p-chip" style={{ display: "inline-flex" }}>
                Clientes ({clients.length})
              </summary>
              <div className="p-table-wrap pt-2">
                <table className="p-table" aria-label="Clientes">
                  <thead>
                    <tr>
                      <th scope="col">Cliente</th>
                      <th scope="col" className="num">
                        Compras
                      </th>
                      <th scope="col" className="num">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong className="p-big">{c.name}</strong>
                          {c.phone ? (
                            <a className="p-sub" href={`tel:${c.phone.replace(/[\s-]/g, "")}`}>
                              {c.phone}
                            </a>
                          ) : null}
                        </td>
                        <td className="num">
                          {c.purchases}
                          {c.lastAt ? <span className="p-sub">última {day(c.lastAt)}</span> : null}
                        </td>
                        <td className="num p-big">{formatMoney(c.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </section>
      </main>
      <PanelTabs current="ventas" owner />
    </>
  );
}
