import Link from "next/link";
import { Suspense } from "react";
import { OrderButton } from "@/components/panel/order-button";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { db } from "@/lib/db";
import { timeLeft, whatsappToCustomer } from "@/lib/panel/order-forms";
import { loadToday } from "@/lib/panel/orders";
import { requirePanelPage } from "@/lib/panel/session";
import { SAME_DAY_CODE, shippingLabel } from "@/lib/shop/checkout";
import { formatMoney, pluralize } from "@/lib/shop/format";

/** Bandeja de entrada del panel (docs/08): lo que hay que hacer hoy. */
export default function TodayPage(props: PageProps<"/panel/hoy">) {
  return (
    <>
      <PanelTop />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Today {...props} />
      </Suspense>
    </>
  );
}

const BACK = "/panel/hoy";

async function Today({ searchParams }: PageProps<"/panel/hoy">) {
  const user = await requirePanelPage("OPERATOR");
  const sp = await searchParams;
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 300) : null;
  const { transfers, toDeliver, attention, encargosPending } = await loadToday(db());
  const now = new Date();
  const empty = !transfers.length && !toDeliver.length && !attention.length;

  return (
    <>
      <main className="p-main">
        <h1 className="p-h1">hoy</h1>
        {msg ? (
          <p className="p-card" role="status">
            {msg}
          </p>
        ) : null}
        {empty ? (
          <p className="p-card">Nada pendiente. Cuando entre un pedido, aparece acá.</p>
        ) : null}

        {transfers.length ? (
          <section aria-labelledby="h-transfers" className="flex flex-col gap-3">
            <h2 id="h-transfers" className="p-section">
              Transferencias a verificar <span className="p-count">{transfers.length}</span>
            </h2>
            {transfers.map((t) => {
              const left = timeLeft(t.paymentDueAt, now);
              return (
                <article key={t.id} className="p-card">
                  <div className="m-row">
                    <Link className="m-row-k" href={`/panel/pedidos/${t.code}`}>
                      {t.code}
                    </Link>
                    <strong>{formatMoney(t.total)}</strong>
                  </div>
                  <p className={left.urgent ? "p-urgent" : "p-hint"}>
                    {left.text === "vencido" ? "Vencido" : `Vence en ${left.text}`} ·{" "}
                    {t.paymentProofUrl ? "subió el comprobante" : "sin comprobante todavía"}
                  </p>
                  <div className="p-actions">
                    {t.paymentProofUrl ? (
                      <a
                        className="p-btn-sec"
                        href={`/panel/pedidos/${t.code}/comprobante`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Ver comprobante
                      </a>
                    ) : null}
                    <OrderButton code={t.code} intent="markPaid" back={BACK} primary />
                    <OrderButton code={t.code} intent="cancel" back={BACK} />
                  </div>
                </article>
              );
            })}
          </section>
        ) : null}

        {toDeliver.length ? (
          <section aria-labelledby="h-deliver" className="flex flex-col gap-3">
            <h2 id="h-deliver" className="p-section">
              Para entregar en Mar del Plata <span className="p-count">{toDeliver.length}</span>
            </h2>
            {toDeliver.map((o) => {
              const wa = whatsappToCustomer(o.customerPhone, o.code);
              const address = [
                [o.street, o.streetNumber].filter(Boolean).join(" "),
                o.floor,
                o.locality,
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <article key={o.id} className="p-card">
                  <div className="m-row">
                    <Link className="m-row-k" href={`/panel/pedidos/${o.code}`}>
                      {o.code}
                    </Link>
                    <span>{o.customerName}</span>
                  </div>
                  <p className={o.shippingCode === SAME_DAY_CODE ? "p-urgent" : "p-hint"}>
                    {o.shippingCode ? shippingLabel(o.shippingCode) : "Entrega"}
                    {o.shippingCode === SAME_DAY_CODE ? " · coordinar el costo por WhatsApp" : ""}
                  </p>
                  <ul className="flex flex-col gap-1">
                    {o.items.map((i, n) => (
                      <li key={n}>
                        {i.quantity} × {i.product.name}
                      </li>
                    ))}
                  </ul>
                  <p className="p-hint">
                    {address}
                    {o.deliveryNotes ? ` · ${o.deliveryNotes}` : ""}
                    {o.deliverTogether ? " · quiere todo junto" : ""}
                  </p>
                  <div className="p-actions">
                    {wa ? (
                      <a className="p-btn-sec" href={wa} target="_blank" rel="noreferrer">
                        WhatsApp
                      </a>
                    ) : o.customerPhone ? (
                      <a className="p-btn-sec" href={`tel:${o.customerPhone}`}>
                        Llamar
                      </a>
                    ) : null}
                    <OrderButton code={o.code} intent="deliverLocal" back={BACK} primary />
                  </div>
                </article>
              );
            })}
          </section>
        ) : null}

        {attention.length ? (
          <section aria-labelledby="h-attention" className="flex flex-col gap-3">
            <h2 id="h-attention" className="p-section">
              Necesitan atención <span className="p-count">{attention.length}</span>
            </h2>
            {attention.map((o) => (
              <article key={o.id} className="p-card">
                <Link className="m-row-k" href={`/panel/pedidos/${o.code}`}>
                  {o.code}
                </Link>
                <p>{o.attentionNote ?? "Revisar el pedido."}</p>
                <div className="p-actions">
                  <OrderButton code={o.code} intent="resolve" back={BACK} />
                </div>
              </article>
            ))}
          </section>
        ) : null}

        {encargosPending ? (
          <p className="p-hint">
            {pluralize(encargosPending, "producto vendido", "productos vendidos")} sin stock propio:
            hay que pedirlos a SM.
          </p>
        ) : null}
      </main>
      <PanelTabs current="hoy" owner={user.role === "OWNER"} />
    </>
  );
}
