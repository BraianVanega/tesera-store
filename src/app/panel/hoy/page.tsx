import Link from "next/link";
import { Suspense } from "react";
import { OrderButton } from "@/components/panel/order-button";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { db } from "@/lib/db";
import { timeLeft } from "@/lib/panel/order-forms";
import { loadToday } from "@/lib/panel/orders";
import { requirePanelPage } from "@/lib/panel/session";
import { formatMoney } from "@/lib/shop/format";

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
  const { transfers, attention } = await loadToday(db());
  const now = new Date();
  const empty = !transfers.length && !attention.length;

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
            <div className="p-list flex flex-col gap-3">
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
                      {t.paymentProofUrl
                        ? "subió el comprobante"
                        : "el comprobante llega por WhatsApp"}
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
            </div>
          </section>
        ) : null}

        {attention.length ? (
          <section aria-labelledby="h-attention" className="flex flex-col gap-3">
            <h2 id="h-attention" className="p-section">
              Necesitan atención <span className="p-count">{attention.length}</span>
            </h2>
            <div className="p-list flex flex-col gap-3">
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
            </div>
          </section>
        ) : null}
      </main>
      <PanelTabs current="hoy" owner={user.role === "OWNER"} />
    </>
  );
}
