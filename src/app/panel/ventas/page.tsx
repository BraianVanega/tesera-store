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

        <ul className="p-list flex flex-col gap-2" aria-label="Pedidos del mes">
          {s.rows.map((r) => (
            <li key={r.code}>
              <Link className="p-card" href={`/panel/pedidos/${r.code}`} style={{ gap: 4 }}>
                <div className="m-row">
                  <strong>{r.code}</strong>
                  <strong>{formatMoney(r.total)}</strong>
                </div>
                <div className="m-row">
                  <span className="p-hint">
                    {shortDate(r.paidAt)} · {PAYMENT_LABEL[r.paymentMethod]} · {ZONE_LABEL[r.zone]}
                  </span>
                  <span className={r.profit === null ? "p-urgent" : "p-hint"}>
                    {r.profit === null ? "sin costo" : `gana ${formatMoney(r.profit)}`}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {!s.rows.length ? <p className="p-card">No hubo ventas pagadas este mes.</p> : null}

        <section className="flex flex-col gap-2" aria-labelledby="h-man">
          <h2 id="h-man" className="p-section">
            Ventas manuales (stock propio)
          </h2>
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
            <div className="p-card" style={{ gap: 6 }}>
              <Row k="Cobrado" v={formatMoney(s.manual.revenue)} />
              {s.manual.shipping ? (
                <Row k="De eso, envíos" v={formatMoney(s.manual.shipping)} />
              ) : null}
              <Row k="Ganancia" v={formatMoney(s.manual.profit)} strong />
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
          <ul className="p-list flex flex-col gap-2" aria-label="Ventas manuales del mes">
            {s.manual.rows.map((m) => (
              <li key={m.id}>
                <details className="p-card" style={{ gap: 4 }}>
                  <summary style={{ listStyle: "none", cursor: "pointer" }}>
                    <div className="m-row">
                      <strong>{m.client?.name ?? "Consumidor final"}</strong>
                      <strong>{formatMoney(m.total)}</strong>
                    </div>
                    <div className="m-row">
                      <span className="p-hint">
                        {shortDate(m.soldAt)} ·{" "}
                        {m.lines.length === 1
                          ? `${m.lines[0]!.quantity} × ${m.lines[0]!.product.name}`
                          : pluralize(m.lines.length, "producto", "productos")}
                      </span>
                      <span className={m.unknown ? "p-urgent" : "p-hint"}>
                        {m.unknown === m.lines.length
                          ? "sin costo"
                          : `gana ${formatMoney(m.profit)}${m.unknown ? " (falta costo)" : ""}`}
                      </span>
                    </div>
                  </summary>
                  <div className="flex flex-col gap-1 pt-2">
                    {m.lines.map((l, i) => (
                      <div key={i} className="m-row">
                        <span>
                          {l.quantity} × {l.product.name}
                        </span>
                        <span>
                          {formatMoney(l.unitPrice * l.quantity)}
                          <span className="p-hint">
                            {" "}
                            ·{" "}
                            {l.unitCost === null
                              ? "sin costo"
                              : `costo ${formatMoney(l.unitCost * l.quantity)}`}
                          </span>
                        </span>
                      </div>
                    ))}
                    {m.shipping ? <Row k="Envío cobrado" v={formatMoney(m.shipping)} /> : null}
                    {m.note ? <p className="p-hint">{m.note}</p> : null}
                    <form action={voidManualSaleAction}>
                      <input type="hidden" name="saleId" value={m.id} />
                      <input type="hidden" name="mes" value={monthKey(month)} />
                      <button className="p-btn-sec" type="submit">
                        Anular venta
                      </button>
                    </form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
          {clients.length ? (
            <details className="p-card" style={{ gap: 6 }}>
              <summary className="p-chip" style={{ display: "inline-flex" }}>
                Clientes ({clients.length})
              </summary>
              <ul className="p-list flex flex-col gap-2 pt-2" aria-label="Clientes">
                {clients.map((c) => (
                  <li key={c.id} className="flex flex-col">
                    <div className="m-row">
                      <strong>{c.name}</strong>
                      <span>{formatMoney(c.total)}</span>
                    </div>
                    <span className="p-hint">
                      {pluralize(c.purchases, "compra", "compras")}
                      {c.lastAt ? ` · última ${shortDate(c.lastAt)}` : ""}
                      {c.phone ? (
                        <>
                          {" · "}
                          <a href={`tel:${c.phone.replace(/[\s-]/g, "")}`}>{c.phone}</a>
                        </>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      </main>
      <PanelTabs current="ventas" owner />
    </>
  );
}
