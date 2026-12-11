import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DiscreetSetting } from "@/components/cuenta/discreet-setting";
import { DeleteAccountForm, ProfileForm } from "@/components/cuenta/forms";
import { listCustomerOrders, listStockAlerts } from "@/lib/account/service";
import { config } from "@/lib/config";
import { currentCustomer } from "@/lib/account/session";
import { db } from "@/lib/db";
import { ORDER_STATUS_LABEL } from "@/lib/orders/transitions";
import { getProvinces } from "@/lib/shop/checkout-server";
import { formatMoney } from "@/lib/shop/format";
import { logoutAction, resendVerifyAction, reorderAction, stockAlertAction } from "./actions";

const MESSAGES: Record<string, string> = {
  verificado: "Listo, confirmamos tu email.",
  "link-vencido": "El link venció o ya se usó. Te podemos mandar uno nuevo.",
  verificacion: "Te mandamos el link de confirmación. Revisá tu email (y la carpeta de spam).",
  clave: "Guardamos tu contraseña nueva.",
};

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "numeric",
  month: "short",
  year: "numeric",
});

export default function Cuenta({ searchParams }: PageProps<"/cuenta">) {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" aria-busy="true" />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/cuenta">, "searchParams">) {
  const [c, sp] = await Promise.all([currentCustomer(), searchParams]);
  if (!c) redirect("/cuenta/entrar");
  const msg = typeof sp.msg === "string" ? MESSAGES[sp.msg] : undefined;
  const [orders, alerts, provinces] = await Promise.all([
    listCustomerOrders(db(), c.id),
    listStockAlerts(db(), c.id),
    getProvinces(),
  ]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="m-eyebrow">club tésera</p>
        <h1 className="m-h2 lg:!text-[52px]">
          {c.name ? `hola, ${c.name.split(" ")[0]}` : "tu cuenta"}
        </h1>
        <p className="m-p !text-sm">{c.email}</p>
      </div>

      {msg ? (
        <p role="status" className="m-box m-0 !text-[15px]">
          {msg}
        </p>
      ) : null}

      {!c.emailVerifiedAt ? (
        <section aria-label="Confirmar email" className="m-box flex flex-col gap-2">
          <p className="m-p !text-[15px]">
            Confirmá tu email con el link que te mandamos: así se activa el{" "}
            {config.club.welcomeDiscountPct}% OFF de tu primera compra por transferencia y te
            podemos avisar cuando vuelva el stock de lo que esperás.
          </p>
          <form action={resendVerifyAction}>
            <button type="submit" className="m-pill m-pill-ghost min-h-11">
              Mandarme el link de nuevo
            </button>
          </form>
        </section>
      ) : null}

      <section aria-labelledby="h-pedidos" className="flex flex-col gap-3">
        <h2 id="h-pedidos" className="m-h3 !text-2xl">
          tus pedidos
        </h2>
        {orders.length === 0 ? (
          <p className="m-p">
            Todavía no hiciste pedidos con esta cuenta.{" "}
            <Link href="/sex-shop" className="t-link underline underline-offset-[3px]">
              Ver el catálogo
            </Link>
            .
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {orders.map((o) => (
              <li key={o.code} className="m-box flex flex-col gap-2 !py-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{o.code}</span>
                  <span className="text-sm text-text-2">{ORDER_STATUS_LABEL[o.status]}</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-sm text-text-2">
                  <span>{dateFmt.format(o.createdAt)}</span>
                  <span>{formatMoney(o.total)}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/pedido/${o.code}?t=${o.trackingToken}`}
                    className="m-pill m-pill-ghost min-h-10 !px-4 !text-sm"
                  >
                    Ver pedido
                  </Link>
                  <form action={reorderAction}>
                    <input type="hidden" name="code" value={o.code} />
                    <button type="submit" className="m-pill m-pill-ghost min-h-10 !px-4 !text-sm">
                      Volver a pedir
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-avisos" className="flex flex-col gap-3">
        <h2 id="h-avisos" className="m-h3 !text-2xl">
          avisos de stock
        </h2>
        {alerts.length === 0 ? (
          <p className="m-p">
            Cuando un producto no tenga stock, tocá «Avisame cuando vuelva» y te escribimos.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {alerts.map(({ product, available, notified }) => (
              <li key={product.id} className="m-box flex items-center justify-between gap-3 !py-3">
                <Link href={`/producto/${product.slug}`} className="t-link min-w-0 truncate">
                  {product.name}
                </Link>
                <span className="flex shrink-0 items-center gap-2 text-sm text-text-2">
                  {available ? "Volvió" : notified ? "Avisado" : "Esperando"}
                  <form action={stockAlertAction}>
                    <input type="hidden" name="productId" value={product.id} />
                    <input type="hidden" name="slug" value={product.slug} />
                    <input type="hidden" name="on" value="0" />
                    <input type="hidden" name="from" value="cuenta" />
                    <button type="submit" className="t-link underline underline-offset-[3px]">
                      Quitar
                    </button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-ver" className="flex flex-col gap-3">
        <h2 id="h-ver" className="m-h3 !text-2xl">
          cómo ves el sitio
        </h2>
        <p className="m-p !text-sm">
          El modo discreto pone el sitio en tonos neutros, desenfoca las fotos y cambia el título de
          la pestaña. Queda guardado en tu cuenta: se aplica cuando entrás desde otro celular o
          computadora.
        </p>
        <DiscreetSetting />
      </section>

      <section aria-labelledby="h-datos" className="flex flex-col gap-3">
        <h2 id="h-datos" className="m-h3 !text-2xl">
          tus datos de entrega
        </h2>
        <p className="m-p !text-sm">Los usamos para completar el checkout por vos.</p>
        <ProfileForm
          provinces={provinces}
          d={{
            name: c.name ?? undefined,
            phone: c.phone ?? undefined,
            street: c.street ?? undefined,
            streetNumber: c.streetNumber ?? undefined,
            floor: c.floor ?? undefined,
            locality: c.locality ?? undefined,
            postalCode: c.postalCode ?? undefined,
            deliveryNotes: c.deliveryNotes ?? undefined,
            provinceId: c.provinceId ?? undefined,
          }}
        />
      </section>

      <form action={logoutAction}>
        <button type="submit" className="m-pill min-h-12">
          Salir de mi cuenta
        </button>
      </form>

      <details className="m-box">
        <summary className="cursor-pointer text-[15px] font-medium">Borrar mi cuenta</summary>
        <div className="pt-3">
          <DeleteAccountForm />
        </div>
      </details>
    </>
  );
}
