import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/cuenta/forms";
import { safeNext } from "@/lib/account/forms";
import { currentCustomer } from "@/lib/account/session";

export default function Entrar({ searchParams }: PageProps<"/cuenta/entrar">) {
  return (
    <>
      <h1 className="m-h2 lg:!text-[52px]">entrá a tu cuenta</h1>
      <Suspense fallback={<div className="min-h-[320px]" aria-busy="true" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/cuenta/entrar">, "searchParams">) {
  const next = safeNext((await searchParams).next);
  if (await currentCustomer()) redirect(next);
  return (
    <>
      <LoginForm next={next} />
      <p className="m-p">
        ¿Todavía no sos del Club Tésera?{" "}
        <Link
          href={`/cuenta/crear?next=${encodeURIComponent(next)}`}
          className="t-link underline underline-offset-[3px]"
        >
          Creá tu cuenta
        </Link>
        .
      </p>
    </>
  );
}
