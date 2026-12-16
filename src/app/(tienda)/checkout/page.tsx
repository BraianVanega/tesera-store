import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { type CheckoutAccount, CheckoutFlow } from "@/components/tienda/checkout";
import { FreeShippingBar } from "@/components/tienda/free-shipping-bar";
import { whatsappUrl } from "@/components/tienda/legal";
import { currentCustomer } from "@/lib/account/session";
import { buildCartView } from "@/lib/shop/cart-view";
import { minOrderError, shipmentLines } from "@/lib/shop/checkout";
import { getProvinces, loadCheckout } from "@/lib/shop/checkout-server";
import { DISCRETE } from "@/lib/shop/constants";
import { formatMoney } from "@/lib/shop/format";
import { zoneLabel } from "@/lib/shop/session";

// Página sensible: título neutro, fuera de buscadores y sin analytics (docs/07).
export const metadata: Metadata = {
  title: { absolute: DISCRETE.neutralTitle },
  robots: { index: false, follow: false },
};

const wrap = "mx-auto w-full max-w-[720px] px-5";

export default function CheckoutPage() {
  return (
    <div className={`${wrap} flex flex-col gap-5 pt-6 pb-8 lg:pt-10`}>
      <div className="flex items-center justify-between gap-3">
        <h1 className="m-h2 lg:!text-[56px]">tu compra</h1>
        <span className="inline-flex items-center gap-2 text-[13px] text-text-2">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <rect x="4" y="11" width="16" height="10" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          Compra privada
        </span>
      </div>
      <Suspense fallback={<div className="min-h-[60vh]" aria-busy="true" />}>
        <Checkout />
      </Suspense>
    </div>
  );
}

async function Checkout() {
  const loaded = await loadCheckout();
  if (!loaded || loaded.checkout.lines.length === 0) redirect("/carrito");
  if (minOrderError(loaded.checkout)) redirect("/carrito"); // el carrito dice cuánto falta
  const { checkout, zone } = loaded;
  const bar = buildCartView(loaded.cart, loaded.products, zone, loaded.thresholds).freeShipping;
  const [provinces, customer] = await Promise.all([getProvinces(), currentCustomer()]);
  const account: CheckoutAccount | null = customer && {
    defaults: {
      name: customer.name ?? undefined,
      email: customer.email,
      phone: customer.phone ?? undefined,
      locality: customer.locality ?? undefined,
      street: customer.street ?? undefined,
      number: customer.streetNumber ?? undefined,
      floor: customer.floor ?? undefined,
      notes: customer.deliveryNotes ?? undefined,
      provinceId: customer.provinceId ?? undefined,
    },
  };

  if (provinces.length === 0) {
    return (
      <div className="m-box flex flex-col gap-2">
        <p className="m-0 font-semibold">No podemos cotizar envíos en este momento</p>
        <p className="m-p !text-sm">Probá de nuevo en unos minutos. Tu carrito queda guardado.</p>
      </div>
    );
  }

  return (
    <>
      <CheckoutFlow
        cp={zone.cp}
        zoneLabel={zoneLabel(zone)}
        provinces={provinces}
        subtotal={formatMoney(checkout.subtotal)}
        lines={shipmentLines(checkout)}
        leftOut={checkout.leftOut}
        account={account}
        freeShippingBar={bar.kind === "bar" ? <FreeShippingBar view={bar} /> : null}
      />
      <HelpBox />
    </>
  );
}

/**
 * Consultas antes de pagar (Brai, 14/12): WhatsApp ayuda, pero el pedido se cierra acá. El
 * mensaje no nombra productos: el chat queda en el celular de la persona.
 */
function HelpBox() {
  const href = whatsappUrl("Hola, tengo una consulta antes de terminar mi compra.");
  if (!href) return null;
  return (
    <div className="m-box flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-0.5">
        <span className="font-semibold">¿Tenés dudas antes de pagar?</span>
        <span className="m-p !text-sm">
          Escribinos y te respondemos. Tu carrito queda guardado.
        </span>
      </div>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="m-pill m-pill-ghost min-h-12 flex-none"
      >
        Consultar por WhatsApp
      </a>
    </div>
  );
}
