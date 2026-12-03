import Link from "next/link";
import { Suspense } from "react";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { db } from "@/lib/db";
import { PAYMENT_LABEL, ZONE_LABEL, shortDate } from "@/lib/panel/order-forms";
import { expenseLabel } from "@/lib/panel/costs-forms";
import { monthSales } from "@/lib/panel/sales";
import { monthKey, monthLabel, parseMonth, shiftMonth } from "@/lib/panel/sales-math";
import { requirePanelPage } from "@/lib/panel/session";
import { formatMoney, pluralize } from "@/lib/shop/format";

/** Ventas y liquidación del mes (solo OWNER, docs/08 y docs/03). */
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
  const s = await monthSales(db(), month);
  const st = s.settlement;

  return (
    <>
      <main className="p-main">
        <h1 className="p-h1">ventas</h1>
        <nav className="flex items-center justify-between" aria-label="Mes">
          <Link className="p-chip" href={`/panel/ventas?mes=${monthKey(shiftMonth(month, -1))}`}>
            ←
          </Link>
          <strong>{monthLabel(month)}</strong>
          <Link className="p-chip" href={`/panel/ventas?mes=${monthKey(shiftMonth(month, 1))}`}>
            →
          </Link>
        </nav>

        <section className="p-card" aria-label="Resumen" style={{ gap: 6 }}>
          <Row k="Pedidos pagados" v={String(s.rows.length)} />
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
          <Row k={`Eric (${s.sharePct} %)`} v={formatMoney(st.operator)} />
          <Row k="Brai" v={formatMoney(st.owner)} strong />
          {st.missingForBreakEven ? (
            <p className="p-hint">
              Faltan {formatMoney(st.missingForBreakEven)} de ganancia para cubrir los costos fijos.
            </p>
          ) : null}
          <p className="p-hint">
            Estimado con los costos de cada pedido.{" "}
            <Link href={`/panel/costos?mes=${monthKey(month)}`}>Cargar gastos y fletes</Link>
          </p>
        </section>

        <ul className="flex flex-col gap-2" aria-label="Pedidos del mes">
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
      </main>
      <PanelTabs current="ventas" owner />
    </>
  );
}
