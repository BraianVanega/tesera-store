import Link from "next/link";
import { Suspense } from "react";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { db } from "@/lib/db";
import { ORDER_STATUS_LABEL } from "@/lib/orders/transitions";
import {
  PAYMENT_LABEL,
  ZONE_LABEL,
  orderFiltersQuery,
  parseOrderFilters,
  shortDate,
  type OrderFilters,
} from "@/lib/panel/order-forms";
import { listOrders } from "@/lib/panel/orders";
import { requirePanelPage } from "@/lib/panel/session";
import { formatMoney, pluralize } from "@/lib/shop/format";

export default function OrdersPage(props: PageProps<"/panel/pedidos">) {
  return (
    <>
      <PanelTop />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Orders {...props} />
      </Suspense>
    </>
  );
}

const GROUPS: { key: OrderFilters["estado"]; label: string }[] = [
  { key: "", label: "Todos" },
  { key: "cobrar", label: "Por cobrar" },
  { key: "pagados", label: "Pagados" },
  { key: "enviados", label: "Enviados" },
  { key: "entregados", label: "Entregados" },
  { key: "cancelados", label: "Cancelados" },
];

async function Orders({ searchParams }: PageProps<"/panel/pedidos">) {
  const user = await requirePanelPage("OPERATOR");
  const sp = await searchParams;
  const f = parseOrderFilters(sp);
  const { rows, total, pages } = await listOrders(db(), f);

  return (
    <>
      <main className="p-main">
        <h1 className="p-h1">pedidos</h1>

        <nav className="flex flex-wrap gap-2" aria-label="Estado">
          {GROUPS.map((g) => (
            <Link
              key={g.key || "todos"}
              className="p-chip"
              href={`/panel/pedidos${orderFiltersQuery(f, { estado: g.key })}`}
              aria-current={f.estado === g.key ? "page" : undefined}
            >
              {g.label}
            </Link>
          ))}
        </nav>

        <form className="flex flex-col gap-2" action="/panel/pedidos">
          {f.estado ? <input type="hidden" name="estado" value={f.estado} /> : null}
          <input
            className="p-input"
            type="search"
            name="q"
            defaultValue={f.q}
            placeholder="Código (TS-…)"
            aria-label="Buscar por código"
          />
          <div className="flex gap-2">
            <select
              className="p-select"
              name="pago"
              defaultValue={f.pago}
              aria-label="Medio de pago"
            >
              <option value="">Todos los pagos</option>
              <option value="MP">Mercado Pago</option>
              <option value="TRANSFER">Transferencia</option>
            </select>
            <select className="p-select" name="zona" defaultValue={f.zona} aria-label="Zona">
              <option value="">Todas las zonas</option>
              <option value="MDP">Mar del Plata</option>
              <option value="AMBA">AMBA</option>
              <option value="INTERIOR">Interior</option>
            </select>
          </div>
          <button className="p-btn-sec" type="submit">
            Filtrar
          </button>
        </form>

        <p className="p-hint">{pluralize(total, "pedido", "pedidos")}</p>
        <ul className="flex flex-col gap-2">
          {rows.map((o) => (
            <li key={o.code}>
              <Link className="p-card" href={`/panel/pedidos/${o.code}`} style={{ gap: 4 }}>
                <div className="m-row">
                  <strong>{o.code}</strong>
                  <strong>{formatMoney(o.total)}</strong>
                </div>
                <div className="m-row">
                  <span className="p-hint">
                    {shortDate(o.createdAt)} · {PAYMENT_LABEL[o.paymentMethod]} ·{" "}
                    {ZONE_LABEL[o.zone]}
                  </span>
                  <span className={o.needsAttention ? "p-urgent" : "p-hint"}>
                    {o.needsAttention ? "⚠ " : ""}
                    {ORDER_STATUS_LABEL[o.status]}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>

        {pages > 1 ? (
          <nav className="flex justify-between" aria-label="Páginas">
            {f.page > 1 ? (
              <Link
                className="p-chip"
                href={`/panel/pedidos${orderFiltersQuery(f, { page: f.page - 1 })}`}
              >
                ← Anteriores
              </Link>
            ) : (
              <span />
            )}
            <span className="p-hint">
              {f.page} de {pages}
            </span>
            {f.page < pages ? (
              <Link
                className="p-chip"
                href={`/panel/pedidos${orderFiltersQuery(f, { page: f.page + 1 })}`}
              >
                Siguientes →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </main>
      <PanelTabs current="pedidos" owner={user.role === "OWNER"} />
    </>
  );
}
