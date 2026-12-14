import Link from "next/link";
import { config } from "@/lib/config";
import { env } from "@/lib/env";

const L = config.legal;
const updatedFmt = new Intl.DateTimeFormat("es-AR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export const legalWrap =
  "mx-auto flex w-full max-w-[720px] flex-col gap-8 px-5 pt-6 pb-12 lg:gap-10 lg:pt-10 lg:pb-20";

/** Contacto mientras no haya email propio (Brai, 13/12): WhatsApp. */
export function whatsappUrl(text?: string): string | null {
  const wa = env().WHATSAPP_NUMBER;
  if (!wa) return null;
  return `https://wa.me/${wa}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Página legal: ruta, título, fecha de actualización, secciones y datos del vendedor al pie. */
export function LegalPage({
  title,
  crumb,
  children,
}: {
  title: string;
  crumb: string;
  children: React.ReactNode;
}) {
  return (
    <article className={legalWrap}>
      <header className="flex flex-col gap-4">
        <nav aria-label="Ruta" className="text-[13px] text-text-2">
          <Link href="/" className="t-link">
            Inicio
          </Link>{" "}
          / {crumb}
        </nav>
        <h1 className="m-h2 lg:!text-[52px]">{title}</h1>
        <p className="m-0 text-sm text-text-2">
          Actualizado el {updatedFmt.format(new Date(L.updated))}.
        </p>
      </header>
      {children}
      <SellerData />
    </article>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="m-legal flex flex-col gap-3">
      <h2 id={id} className="m-h3 !text-2xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SellerData() {
  const wa = whatsappUrl();
  return (
    <section aria-label="Datos del vendedor" className="m-box flex flex-col gap-2 lg:!p-7">
      <span className="m-eyebrow">quién vende</span>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
        <dt className="text-text-2">Vendedor</dt>
        <dd className="m-0">{L.sellerName}</dd>
        <dt className="text-text-2">CUIT</dt>
        <dd className="m-0">{L.cuit}</dd>
        <dt className="text-text-2">Domicilio</dt>
        <dd className="m-0">{L.address}</dd>
        {wa && (
          <>
            <dt className="text-text-2">Contacto</dt>
            <dd className="m-0">
              <a href={wa} target="_blank" rel="noopener noreferrer" className="t-link underline">
                WhatsApp
              </a>
            </dd>
          </>
        )}
      </dl>
      <a
        href={L.consumerComplaintsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="t-link self-start text-[15px] underline underline-offset-[3px]"
      >
        Defensa de las y los consumidores. Para reclamos ingresá acá
      </a>
    </section>
  );
}
