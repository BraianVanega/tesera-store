import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/tienda/legal";
import { config } from "@/lib/config";
import { formatMoney } from "@/lib/shop/format";

export const metadata: Metadata = {
  title: "Términos y condiciones",
  description:
    "Condiciones de compra de Tésera: precios, pagos, envíos, arrepentimiento y garantía.",
  alternates: { canonical: "/terminos" },
};

const L = config.legal;

// Borrador (Brai, 13/12): revisar con un profesional (docs/11).
export default function Terminos() {
  return (
    <LegalPage title="términos y condiciones" crumb="Términos y condiciones">
      <LegalSection id="t-quien" title="Quién vende">
        <p>
          Tésera es la tienda online de <strong>{L.sellerName}</strong>, CUIT {L.cuit}, con
          domicilio en {L.address}. Al comprar aceptás estas condiciones.
        </p>
      </LegalSection>
      <LegalSection id="t-edad" title="Solo mayores de 18 años">
        <p>
          El sitio y las compras son solo para mayores de 18 años. Al comprar confirmás que lo sos.
        </p>
      </LegalSection>
      <LegalSection id="t-precios" title="Precios y descuentos">
        <ul>
          <li>Los precios están en pesos argentinos y son finales.</li>
          {config.minOrderSubtotal > 0 && (
            <li>
              La compra mínima es de {formatMoney(config.minOrderSubtotal)} en productos, sin contar
              el envío.
            </li>
          )}
          <li>Es el mismo precio pagando con transferencia o con Mercado Pago.</li>
          <li>
            Los precios pueden cambiar sin aviso. Vale el precio que ves al confirmar tu pedido.
          </li>
          <li>
            Club Tésera: {config.club.welcomeDiscountPct}% OFF en la primera compra de una cuenta
            con el email verificado, pagando por transferencia. Puede no aplicar a algunos pedidos:
            si aplica, lo ves en el checkout antes de pagar. No se suma a otras promociones.
          </li>
        </ul>
      </LegalSection>
      <LegalSection id="t-stock" title="Stock">
        <p>
          Los productos se venden según disponibilidad. Si después de pagar un producto se queda sin
          stock, te avisamos y te devolvemos el total por el mismo medio de pago.
        </p>
      </LegalSection>
      <LegalSection id="t-pagos" title="Pagos">
        <ul>
          <li>
            Mercado Pago: tarjeta de crédito o débito, dinero en cuenta o efectivo. Los datos de tu
            tarjeta los procesa Mercado Pago; nosotros no los vemos.
          </li>
          <li>
            Transferencia: reservamos tu pedido 24 h. Si en ese plazo no se acredita, el pedido se
            cancela solo.
          </li>
          <li>En el resumen de tu tarjeta o en tu banco figura TESERA.</li>
        </ul>
      </LegalSection>
      <LegalSection id="t-envios" title="Envíos">
        <p>
          Enviamos a todo el país en caja neutra, sin logos ni descripción del contenido. El costo y
          el plazo de entrega los ves antes de pagar; los plazos son los que informa el transporte.
          El envío gratis depende del monto del pedido y de tu zona: lo ves en el carrito. Más
          detalle en <Link href="/envios-discretos">envíos discretos</Link>.
        </p>
      </LegalSection>
      <LegalSection id="t-arrepentimiento" title="Arrepentimiento">
        <p>
          Tenés {L.revocationDays} días corridos desde que recibís tu pedido para arrepentirte de la
          compra, sin explicar el motivo y sin costo, con el{" "}
          <Link href="/arrepentimiento">botón de arrepentimiento</Link>. El detalle está en{" "}
          <Link href="/cambios-y-devoluciones">cambios y devoluciones</Link>.
        </p>
      </LegalSection>
      <LegalSection id="t-garantia" title="Garantía">
        <p>
          Los productos son nuevos y tienen la garantía legal de la Ley 24.240 de Defensa del
          Consumidor. Si algo llega con una falla o no es lo que pediste, escribinos y lo resolvemos
          sin costo para vos.
        </p>
      </LegalSection>
      <LegalSection id="t-datos" title="Tus datos">
        <p>
          Usamos tus datos solo para tu compra y tu cuenta. Lo explicamos en la{" "}
          <Link href="/privacidad">política de privacidad</Link>.
        </p>
      </LegalSection>
      <LegalSection id="t-ley" title="Ley aplicable">
        <p>
          Estas condiciones se rigen por las leyes de la República Argentina, en especial la Ley
          24.240 de Defensa del Consumidor.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
