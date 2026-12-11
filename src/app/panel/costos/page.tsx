import Link from "next/link";
import { Suspense } from "react";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { db } from "@/lib/db";
import { loadCosts } from "@/lib/panel/costs";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_LABEL,
  expenseLabel,
  todayInput,
} from "@/lib/panel/costs-forms";
import { shortDate } from "@/lib/panel/order-forms";
import { monthKey, monthLabel, parseMonth, shiftMonth } from "@/lib/panel/sales-math";
import { requirePanelPage } from "@/lib/panel/session";
import { formatMoney } from "@/lib/shop/format";
import { costAction } from "./actions";

/** Gastos del mes y flete de las compras (solo OWNER). Alimenta la liquidación de Ventas. */
export default function CostsPage(props: PageProps<"/panel/costos">) {
  return (
    <>
      <PanelTop />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Costs {...props} />
      </Suspense>
    </>
  );
}

async function Costs({ searchParams }: PageProps<"/panel/costos">) {
  await requirePanelPage("OWNER");
  const sp = await searchParams;
  const now = new Date();
  const month = parseMonth(sp.mes, now);
  const mes = monthKey(month);
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 300) : null;
  const c = await loadCosts(db(), month);
  const Mes = <input type="hidden" name="mes" value={mes} />;

  return (
    <>
      <main className="p-main">
        <h1 className="p-h1">costos</h1>
        {msg ? (
          <p className="p-card" role="status">
            {msg}
          </p>
        ) : null}
        <nav className="flex items-center justify-between" aria-label="Mes">
          <Link className="p-chip" href={`/panel/costos?mes=${monthKey(shiftMonth(month, -1))}`}>
            ←
          </Link>
          <strong>{monthLabel(month)}</strong>
          <Link className="p-chip" href={`/panel/costos?mes=${monthKey(shiftMonth(month, 1))}`}>
            →
          </Link>
        </nav>

        <div className="p-cols">
          <section className="p-card" aria-labelledby="h-month" style={{ gap: 8 }}>
            <h2 id="h-month" className="p-section">
              Gastos de {monthLabel(month)}
            </h2>
            {[...c.recurring, ...c.oneOff].map((e) => (
              <div key={e.id} className="flex flex-col gap-1">
                <div className="m-row">
                  <span>
                    {expenseLabel(e)}
                    <span className="p-hint">
                      {e.recurring
                        ? ` · fijo desde ${monthLabel(parseMonth(undefined, e.date))}${e.endedAt ? `, de baja el ${shortDate(e.endedAt).slice(0, 5)}` : ""}`
                        : ` · ${shortDate(e.date).slice(0, 5)}`}
                    </span>
                  </span>
                  <strong>{formatMoney(e.amount)}</strong>
                </div>
                <form action={costAction} className="flex justify-end">
                  {Mes}
                  <input type="hidden" name="id" value={e.id} />
                  {e.recurring && !e.endedAt ? (
                    <button className="p-chip" type="submit" name="intent" value="end">
                      Dar de baja
                    </button>
                  ) : null}
                  {!e.recurring ? (
                    <button className="p-chip" type="submit" name="intent" value="delete">
                      Borrar
                    </button>
                  ) : null}
                </form>
              </div>
            ))}
            {!c.recurring.length && !c.oneOff.length ? (
              <p className="p-hint">Todavía no hay gastos en este mes.</p>
            ) : null}
            <div className="m-row">
              <span className="m-row-k">Total del mes</span>
              <strong>{formatMoney(c.total)}</strong>
            </div>
            <p className="p-hint">
              Se descuentan de la ganancia de la tienda.{" "}
              <Link href={`/panel/ventas?mes=${mes}`}>Ver ventas</Link>
            </p>
          </section>

          <section className="p-card" aria-labelledby="h-add" style={{ gap: 8 }}>
            <h2 id="h-add" className="p-section">
              Agregar gasto
            </h2>
            <form action={costAction} className="flex flex-col gap-2">
              <input type="hidden" name="intent" value="add" />
              {Mes}
              <label className="p-label">
                Tipo
                <select className="p-select" name="category" defaultValue="OTRO">
                  {EXPENSE_CATEGORIES.map((k) => (
                    <option key={k} value={k}>
                      {EXPENSE_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="p-label">
                Monto
                <input className="p-input" name="amount" inputMode="numeric" required />
              </label>
              <label className="p-label">
                Fecha
                <input
                  className="p-input"
                  type="date"
                  name="date"
                  defaultValue={todayInput(now)}
                  required
                />
              </label>
              <input className="p-input" name="note" placeholder="Detalle (opcional)" />
              <label className="p-check">
                <input type="checkbox" name="recurring" /> Se repite todos los meses
              </label>
              <button className="p-btn" type="submit">
                Agregar
              </button>
            </form>
            <p className="p-hint">
              El flete de una compra de stock no va acá: cargalo abajo, en su compra.
            </p>
          </section>

          <section className="p-card" aria-labelledby="h-freight" style={{ gap: 10 }}>
            <h2 id="h-freight" className="p-section">
              Flete de compras de stock
            </h2>
            <p className="p-hint">
              Se reparte entre los productos de la compra según su valor y sube su costo por unidad.
            </p>
            {c.restocks.map((r) => (
              <form key={r.id} action={costAction} className="flex flex-col gap-2">
                <input type="hidden" name="intent" value="freight" />
                <input type="hidden" name="restockId" value={r.id} />
                {Mes}
                <div className="m-row">
                  <span>
                    {r.supplier} {r.supplierRef ? `NP ${r.supplierRef}` : ""}
                    <span className="p-hint">
                      {" "}
                      · {r._count.lines} productos
                      {r.total ? ` · ${formatMoney(r.total)}` : ""}
                    </span>
                  </span>
                  <span className="p-hint">
                    {r.receivedAt ? shortDate(r.receivedAt).slice(0, 5) : r.status.toLowerCase()}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    className="p-input"
                    name="amount"
                    inputMode="numeric"
                    defaultValue={r.shippingCost ?? ""}
                    placeholder="Flete pagado"
                    aria-label={`Flete de la compra ${r.supplierRef ?? ""}`}
                    required
                  />
                  <button className="p-btn-sec" type="submit">
                    Repartir
                  </button>
                </div>
              </form>
            ))}
            {!c.restocks.length ? (
              <p className="p-hint">No hay compras de stock cargadas.</p>
            ) : null}
          </section>
        </div>
      </main>
      <PanelTabs current="ventas" owner />
    </>
  );
}
