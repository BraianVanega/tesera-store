import Link from "next/link";
import { Suspense } from "react";
import { ResetForm } from "@/components/cuenta/forms";

export default function Restablecer({ searchParams }: PageProps<"/cuenta/restablecer">) {
  return (
    <>
      <h1 className="m-h2 lg:!text-[52px]">contraseña nueva</h1>
      <Suspense fallback={<div className="min-h-[200px]" aria-busy="true" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/cuenta/restablecer">, "searchParams">) {
  const t = (await searchParams).t;
  if (typeof t !== "string" || t.length < 20) {
    return (
      <p className="m-p">
        Este link no es válido.{" "}
        <Link href="/cuenta/olvide" className="t-link underline underline-offset-[3px]">
          Pedí uno nuevo
        </Link>
        .
      </p>
    );
  }
  return <ResetForm token={t} />;
}
