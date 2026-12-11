import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/json-ld";
import { FaqList } from "@/components/tienda/faq";
import { env } from "@/lib/env";
import { allFaq, HELP_UPDATED } from "@/lib/seo/help";
import { getFreeShipping } from "@/lib/shop/data";
import { breadcrumbLd, faqLd, webPageLd } from "@/lib/seo/jsonld";

const TITLE = "Preguntas frecuentes";
const DESCRIPTION =
  "Envíos discretos, plazos, pagos con Mercado Pago o transferencia, el Club Tésera, qué figura en tu tarjeta y cómo funciona el modo discreto.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/preguntas-frecuentes" },
};

export default async function PreguntasFrecuentes() {
  const site = env().SITE_URL;
  const groups = allFaq(await getFreeShipping());
  return (
    <article className="mx-auto flex w-full max-w-[720px] flex-col gap-8 px-5 pt-6 pb-12 lg:gap-10 lg:pt-10 lg:pb-20">
      <JsonLd
        data={[
          webPageLd(site, {
            path: "/preguntas-frecuentes",
            name: TITLE,
            description: DESCRIPTION,
            dateModified: HELP_UPDATED,
          }),
          faqLd(groups.flatMap((g) => g.items)),
          breadcrumbLd(site, [
            { name: "Inicio", path: "/" },
            { name: TITLE, path: "/preguntas-frecuentes" },
          ]),
        ]}
      />
      <header className="flex flex-col gap-4">
        <nav aria-label="Ruta" className="text-[13px] text-text-2">
          <Link href="/" className="t-link">
            Inicio
          </Link>{" "}
          / Preguntas frecuentes
        </nav>
        <h1 className="m-h2 lg:!text-[52px]">preguntas frecuentes</h1>
      </header>

      {groups.map((g) => (
        <section key={g.title} aria-labelledby={`h-${g.title}`} className="flex flex-col gap-4">
          <h2 id={`h-${g.title}`} className="m-h3 !text-2xl">
            {g.title}
          </h2>
          <FaqList items={g.items} />
        </section>
      ))}

      <p className="m-p">
        Más detalle sobre plazos y costos en{" "}
        <Link href="/envios-discretos" className="t-link underline underline-offset-[3px]">
          envíos discretos
        </Link>
        .
      </p>
    </article>
  );
}
