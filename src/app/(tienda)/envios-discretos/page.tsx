import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/json-ld";
import { FaqList } from "@/components/tienda/faq";
import { config } from "@/lib/config";
import { env } from "@/lib/env";
import { HELP_UPDATED, SHIPPING_ANSWER, shippingFaq, shippingTable } from "@/lib/seo/help";
import { getFreeShipping } from "@/lib/shop/data";
import { breadcrumbLd, webPageLd } from "@/lib/seo/jsonld";

const TITLE = "Envíos discretos a todo el país";
const DESCRIPTION =
  "Cómo enviamos: caja 100% neutra, plazos por zona (24 h en CABA y GBA), envío gratis y qué figura en el resumen de tu tarjeta.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/envios-discretos" },
};

const wrap =
  "mx-auto flex w-full max-w-[720px] flex-col gap-8 px-5 pt-6 pb-12 lg:gap-10 lg:pt-10 lg:pb-20";

export default async function EnviosDiscretos() {
  const site = env().SITE_URL;
  const free = await getFreeShipping();
  return (
    <article className={wrap}>
      <JsonLd
        data={[
          webPageLd(site, {
            path: "/envios-discretos",
            name: TITLE,
            description: DESCRIPTION,
            dateModified: HELP_UPDATED,
          }),
          breadcrumbLd(site, [
            { name: "Inicio", path: "/" },
            { name: "Envíos discretos", path: "/envios-discretos" },
          ]),
        ]}
      />
      <header className="flex flex-col gap-4">
        <nav aria-label="Ruta" className="text-[13px] text-text-2">
          <Link href="/" className="t-link">
            Inicio
          </Link>{" "}
          / Envíos discretos
        </nav>
        <h1 className="m-h2 lg:!text-[52px]">envíos discretos</h1>
      </header>

      <section aria-label="Respuesta corta" className="m-box flex flex-col gap-2 lg:!p-7">
        <span className="m-eyebrow">en corto</span>
        <p className="m-0 text-[17px] leading-[1.6]">{SHIPPING_ANSWER}</p>
      </section>

      <section aria-labelledby="h-caja" className="flex flex-col gap-3">
        <h2 id="h-caja" className="m-h3 !text-2xl">
          ¿Cómo es el paquete?
        </h2>
        <ul className="m-p flex list-disc flex-col gap-1.5 pl-5 !text-[16px]">
          <li>Caja 100% neutra, sin logos ni descripción del contenido.</li>
          <li>
            En el resumen de tu tarjeta o banco figura {config.mp.statementDescriptor}, sin mención
            del rubro.
          </li>
          <li>
            Los emails tienen asuntos neutros («Tu pedido», «Novedades de tu compra») y no nombran
            productos.
          </li>
          <li>Una sola entrega por pedido.</li>
        </ul>
      </section>

      <section aria-labelledby="h-plazos" className="flex flex-col gap-3">
        <h2 id="h-plazos" className="m-h3 !text-2xl">
          ¿Cuánto tarda y cuánto cuesta?
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[15px]">
            <caption className="sr-only">Plazos y envío gratis por zona</caption>
            <thead>
              <tr className="border-b border-border text-text-2">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Zona
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Plazo
                </th>
                <th scope="col" className="py-2 font-medium">
                  Envío gratis
                </th>
              </tr>
            </thead>
            <tbody>
              {shippingTable(free).map((r) => (
                <tr key={r.zone} className="border-b border-border align-top">
                  <th scope="row" className="py-3 pr-4 font-medium">
                    {r.zone}
                  </th>
                  <td className="py-3 pr-4">{r.delivery}</td>
                  <td className="py-3">{r.freeFrom}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="m-p !text-[15px]">
          El envío gratis se calcula sobre el precio de lista. El costo exacto lo ves en el carrito
          al ingresar tu código postal, antes de pagar.
        </p>
      </section>

      <section aria-labelledby="h-faq" className="flex flex-col gap-4">
        <h2 id="h-faq" className="m-h2">
          preguntas frecuentes
        </h2>
        <FaqList items={shippingFaq(free)} />
        <Link href="/preguntas-frecuentes" className="t-link self-start text-[15px]">
          Ver todas las preguntas frecuentes
        </Link>
      </section>

      <Link href="/sex-shop" className="m-pill self-start">
        ver el catálogo
      </Link>
    </article>
  );
}
