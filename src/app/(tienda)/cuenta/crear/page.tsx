import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RegisterForm } from "@/components/cuenta/forms";
import { safeNext } from "@/lib/account/forms";
import { currentCustomer } from "@/lib/account/session";
import { config } from "@/lib/config";

const BENEFITS = [
  `${config.club.welcomeDiscountPct}% OFF en tu primera compra pagando con Mercado Pago, o envío gratis si pagás por transferencia.`,
  "Tus datos de entrega guardados: comprás en menos pasos.",
  "Tu historial de pedidos y «volver a pedir» con un toque.",
  "Te avisamos cuando vuelve a haber stock de lo que esperás.",
  "Descuentos y promociones solo para el club.",
];

export default function Crear({ searchParams }: PageProps<"/cuenta/crear">) {
  return (
    <>
      <div className="flex flex-col gap-3">
        <p className="m-eyebrow">club tésera</p>
        <h1 className="m-h2 lg:!text-[52px]">creá tu cuenta</h1>
        <p className="m-p">Es opcional: podés comprar sin cuenta. Siendo parte del club tenés:</p>
        <ul className="m-p flex list-disc flex-col gap-1.5 pl-5 !text-[15px]">
          {BENEFITS.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </div>
      <Suspense fallback={<div className="min-h-[360px]" aria-busy="true" />}>
        <Body searchParams={searchParams} />
      </Suspense>
      <p className="m-p !text-sm">
        Los beneficios de bienvenida se activan cuando confirmás tu email y aplican si el pedido lo
        permite. Podés borrar tu cuenta cuando quieras.
      </p>
    </>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/cuenta/crear">, "searchParams">) {
  const next = safeNext((await searchParams).next);
  if (await currentCustomer()) redirect(next);
  return (
    <>
      <RegisterForm next={next} />
      <p className="m-p">
        ¿Ya tenés cuenta?{" "}
        <Link
          href={`/cuenta/entrar?next=${encodeURIComponent(next)}`}
          className="t-link underline underline-offset-[3px]"
        >
          Entrá
        </Link>
        .
      </p>
    </>
  );
}
