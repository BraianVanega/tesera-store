import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ProductCard, ProductGridSkeleton } from "@/components/tienda/product";
import { env } from "@/lib/env";
import { getCatalog } from "@/lib/shop/data";
import { productBadge } from "@/lib/shop/view";

/**
 * Catálogo para amigos (Brai, 02/12): solo lo que hay en mano en Mar del Plata, para mandar el
 * link o una captura. No está en el menú ni se indexa. Cada tarjeta lleva a la ficha y se compra
 * con el checkout de siempre (cadete mañana, retiro o envío en el día).
 */
export const metadata: Metadata = {
  title: "Lo que tenemos en mano",
  robots: { index: false, follow: false },
};

const MDP = { zone: "MDP", cp: "7600" } as const;
const wrap = "mx-auto w-full max-w-[1280px] px-5 lg:px-14";

export default function FriendsPage() {
  return (
    <>
      <section className={`${wrap} flex flex-col gap-3 pt-6 pb-4 lg:pt-10 lg:pb-6`}>
        <span className="m-eyebrow">Stock propio · Mar del Plata</span>
        <h1 className="m-h2 lg:!text-[72px]">lo que tenemos en mano</h1>
        <p className="m-p lg:!text-[17px]">
          Llega mañana con cadete o lo retirás en el día. 10% OFF pagando por transferencia. Siempre
          en caja neutra.
        </p>
      </section>
      <Suspense
        fallback={
          <div className={`${wrap} pb-16`}>
            <ProductGridSkeleton count={6} cols="grid-cols-2 lg:grid-cols-3" />
          </div>
        }
      >
        <FriendsGrid />
      </Suspense>
    </>
  );
}

async function FriendsGrid() {
  await connection(); // nunca en el build: lee la base
  const products = (await getCatalog()).filter((p) => p.availabilityInput.localQuantity > 0);
  const wa = env().WHATSAPP_NUMBER;
  return (
    <section className={`${wrap} flex flex-col gap-8 pb-16 lg:pb-24`}>
      {products.length ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 lg:grid-cols-3 lg:gap-4 lg:gap-y-8">
          {products.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              badge={productBadge(p, MDP)}
              sizes="(min-width: 1024px) 30vw, 50vw"
            />
          ))}
        </div>
      ) : (
        <p className="m-p">Por ahora no tenemos nada en mano. Mirá el catálogo completo.</p>
      )}
      {wa ? (
        <a
          className="m-pill self-center"
          href={`https://wa.me/${wa}?text=${encodeURIComponent("Hola! Tengo una consulta.")}`}
          rel="noopener noreferrer"
          target="_blank"
        >
          consultanos por WhatsApp
        </a>
      ) : null}
    </section>
  );
}
