import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrderButton } from "@/components/panel/order-button";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { ORDER_CODE_RE } from "@/lib/orders/code";
import { ORDER_STATUS_LABEL } from "@/lib/orders/transitions";
import {
  PAYMENT_LABEL,
  SOURCE_LABEL,
  ZONE_LABEL,
  orderProfit,
  shortDate,
  whatsappToCustomer,
} from "@/lib/panel/order-forms";
import { getOrderDetail } from "@/lib/panel/orders";
import { requirePanelPage } from "@/lib/panel/session";
import { shippingLabel } from "@/lib/shop/checkout";
import { formatMoney } from "@/lib/shop/format";

export default function OrderPage(props: PageProps<"/panel/pedidos/[code]">) {
  return (
    <>
      <PanelTop />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Order {...props} />
      </Suspense>
    </>
  );
}

async function Order({ params, searchParams }: PageProps<"/panel/pedidos/[code]">) {
  const user = await requirePanelPage("OPERATOR");
  const { code } = await params;
  const sp = await searchParams;
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 300) : null;
  const data = ORDER_CODE_RE.test(code) ? await getOrderDetail(db(), code) : null;
  if (!data) notFound();
  const { order: o, costedItems, actions, verifiedByEmail } = data;
  const owner = user.role === "OWNER";
  const back = `/panel/pedidos/${o.code}`;
  const wa = whatsappToCustomer(o.customerPhone, o.code);
  const profit = owner
    ? orderProfit(
        { ...o, items: costedItems },
        {
          mpFeePct: config.listPrice.mpFeePct,
          smDropshipFee: config.smDropshipFeePerOrder,
        },
      )
    : null;
  const address = [
    [o.street, o.streetNumber].filter(Boolean).join(" "),
    o.floor,
    o.locality,
    o.province,
    o.postalCode,
  ]
    .filter(Boolean)
    .join(", ");

  const timeline: [string, Date | null | undefined, string?][] = [
    ["Creado", o.createdAt],
    ["Pagado", o.paidAt, verifiedByEmail ? `verificó ${verifiedByEmail.split("@")[0]}` : undefined],
    [
      "Despachado a SM",
      o.dispatchedAt,
      o.supplierOrderId ? `pedido SM ${o.supplierOrderId}` : undefined,
    ],
    ["Entregado lo de tu stock", o.localDeliveredAt],
  ];

  return (
    <>
      <main className="p-main">
        <Link className="p-hint" href="/panel/pedidos">
          ← Pedidos
        </Link>
        <div className="flex items-end justify-between gap-2">
          <h1 className="p-h1" style={{ textTransform: "none" }}>
            {o.code}
          </h1>
          <span className={o.needsAttention ? "p-urgent" : "p-badge"}>
            {ORDER_STATUS_LABEL[o.status]}
          </span>
        </div>
        {msg ? (
          <p className="p-card" role="status">
            {msg}
          </p>
        ) : null}
        {o.needsAttention && o.attentionNote ? (
          <p className="p-card p-urgent">{o.attentionNote}</p>
        ) : null}

        {actions.length ? (
          <div className="p-actions">
            {o.paymentProofUrl ? (
              <a
                className="p-btn-sec"
                href={`/panel/pedidos/${o.code}/comprobante`}
                target="_blank"
                rel="noreferrer"
              >
                Ver comprobante
              </a>
            ) : null}
            {actions.map((a) => (
              <OrderButton
                key={a}
                code={o.code}
                intent={a}
                back={back}
                primary={a !== "cancel" && a !== "resolve"}
              />
            ))}
          </div>
        ) : null}

        <section className="p-card" aria-label="Productos">
          {o.items.map((i) => (
            <div key={i.id} className="m-row">
              <span>
                {i.quantity} × {i.product.name}
                <span className="p-hint"> · {SOURCE_LABEL[i.source]}</span>
              </span>
              <span>{formatMoney(i.unitPrice * i.quantity)}</span>
            </div>
          ))}
          <div className="m-row">
            <span className="m-row-k">Subtotal</span>
            <span>{formatMoney(o.subtotal)}</span>
          </div>
          {o.discount ? (
            <div className="m-row">
              <span className="m-row-k">Descuento transferencia</span>
              <span>{formatMoney(-o.discount)}</span>
            </div>
          ) : null}
          <div className="m-row">
            <span className="m-row-k">Envío</span>
            <span>{o.shippingCharged ? formatMoney(o.shippingCharged) : "gratis"}</span>
          </div>
          <div className="m-row">
            <span className="m-row-k">Total · {PAYMENT_LABEL[o.paymentMethod]}</span>
            <strong>{formatMoney(o.total)}</strong>
          </div>
          {owner ? (
            <div className="m-row">
              <span className="m-row-k">Ganancia estimada</span>
              <span>{profit != null ? formatMoney(profit) : "sin costo cargado"}</span>
            </div>
          ) : null}
        </section>

        <section className="p-card" aria-label="Entrega">
          <div className="m-row">
            <span className="m-row-k">Zona</span>
            <span>{ZONE_LABEL[o.zone]}</span>
          </div>
          {o.shippingCode ? (
            <div className="m-row">
              <span className="m-row-k">Entrega</span>
              <span>{shippingLabel(o.shippingCode)}</span>
            </div>
          ) : null}
          {o.customerName ? <p>{o.customerName}</p> : null}
          {address ? <p className="p-hint">{address}</p> : null}
          {o.deliveryNotes ? <p className="p-hint">Indicaciones: {o.deliveryNotes}</p> : null}
          {o.deliverTogether ? <p className="p-hint">Prefiere recibir todo junto.</p> : null}
          {o.trackingCode ? <p>Seguimiento: {o.trackingCode}</p> : null}
          <div className="p-actions">
            {wa ? (
              <a className="p-btn-sec" href={wa} target="_blank" rel="noreferrer">
                WhatsApp
              </a>
            ) : null}
            {o.customerPhone ? (
              <a className="p-btn-sec" href={`tel:${o.customerPhone}`}>
                Llamar
              </a>
            ) : null}
          </div>
        </section>

        <section className="p-card" aria-label="Historial">
          {timeline
            .filter(([, d]) => d)
            .map(([label, d, note]) => (
              <div key={label} className="m-row">
                <span className="m-row-k">
                  {label}
                  {note ? <span className="p-hint"> · {note}</span> : null}
                </span>
                <span>{shortDate(d!)}</span>
              </div>
            ))}
          {o.paymentDueAt && o.status === "PENDING_PAYMENT" ? (
            <div className="m-row">
              <span className="m-row-k">Vence el pago</span>
              <span>{shortDate(o.paymentDueAt)}</span>
            </div>
          ) : null}
        </section>
      </main>
      <PanelTabs current="pedidos" owner={owner} />
    </>
  );
}
