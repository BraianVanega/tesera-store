import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/tienda/legal";
import { config } from "@/lib/config";

export const metadata: Metadata = {
  title: "Cambios y devoluciones",
  description:
    "Cómo arrepentirte de una compra en Tésera, qué pasa si algo llega fallado y cómo es el reintegro.",
  alternates: { canonical: "/cambios-y-devoluciones" },
};

const L = config.legal;

// Borrador (Brai, 13/12): revisar con un profesional, sobre todo la regla de higiene (docs/11).
export default function CambiosYDevoluciones() {
  return (
    <LegalPage title="cambios y devoluciones" crumb="Cambios y devoluciones">
      <LegalSection id="c-arrepentimiento" title="Si te arrepentiste">
        <ul>
          <li>
            Tenés <strong>{L.revocationDays} días corridos</strong> desde que recibís tu pedido. No
            hace falta explicar el motivo.
          </li>
          <li>
            Pedilo con el <Link href="/arrepentimiento">botón de arrepentimiento</Link>: solo
            necesitás el código del pedido y el email o el teléfono de la compra. Te damos un código
            de trámite en el momento.
          </li>
          <li>
            Te escribimos dentro de las 24 h para coordinar la devolución. El envío de vuelta no
            tiene costo para vos.
          </li>
          <li>
            Por higiene, el producto tiene que volver sin uso, con su envoltorio original y cerrado.
          </li>
          <li>
            Cuando lo recibimos, te devolvemos el total, envío incluido, por el mismo medio de pago.
          </li>
        </ul>
      </LegalSection>
      <LegalSection id="c-falla" title="Si llegó con una falla o no es lo que pediste">
        <p>
          Escribinos por WhatsApp con el código del pedido y una foto. Lo cambiamos o te devolvemos
          el dinero, sin costo para vos. Los productos tienen la garantía legal de la Ley 24.240.
        </p>
      </LegalSection>
      <LegalSection id="c-sin-pagar" title="Pedidos sin pagar">
        <p>
          Si elegiste transferencia y no se acredita en 24 h, el pedido se cancela solo: no tenés
          que hacer nada.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
