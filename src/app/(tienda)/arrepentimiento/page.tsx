import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection, whatsappUrl } from "@/components/tienda/legal";
import { RevocationForm } from "@/components/tienda/revocation-form";
import { config } from "@/lib/config";

export const metadata: Metadata = {
  title: "Botón de arrepentimiento",
  description:
    "Arrepentite de tu compra sin explicar el motivo: con el código del pedido y el email o teléfono.",
  alternates: { canonical: "/arrepentimiento" },
};

/** Botón de arrepentimiento (Res. 424/2020): sin cuenta ni otro trámite. */
export default function Arrepentimiento() {
  const wa = whatsappUrl("Hola, quiero arrepentirme de una compra.");
  return (
    <LegalPage title="botón de arrepentimiento" crumb="Botón de arrepentimiento">
      <p className="m-0 text-[17px] leading-[1.6]">
        Tenés {config.legal.revocationDays} días corridos desde que recibís tu pedido para
        arrepentirte de la compra, sin explicar el motivo y sin costo. No hace falta tener cuenta.
      </p>
      <RevocationForm />
      <LegalSection id="a-despues" title="Qué pasa después">
        <ul>
          <li>Te damos un código de trámite en el momento, y también por email si lo tenemos.</li>
          <li>Te escribimos dentro de las 24 h para coordinar la devolución, sin costo.</li>
          <li>
            El detalle está en <Link href="/cambios-y-devoluciones">cambios y devoluciones</Link>.
          </li>
          {wa && (
            <li>
              ¿No tenés el código del pedido?{" "}
              <a href={wa} target="_blank" rel="noopener noreferrer">
                Escribinos por WhatsApp
              </a>
              .
            </li>
          )}
        </ul>
      </LegalSection>
    </LegalPage>
  );
}
