import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/tienda/legal";
import { config } from "@/lib/config";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description:
    "Qué datos usamos en Tésera, para qué, con quién se comparten, cookies y tus derechos.",
  alternates: { canonical: "/privacidad" },
};

const L = config.legal;

/** Cookies propias de la tienda (todas necesarias; ninguna de publicidad ni de terceros). */
const COOKIES = [
  ["tsr_carrito", "Lo que agregaste al carrito."],
  ["tsr_zona", "Tu código postal, para mostrarte plazos y envío."],
  ["tsr_discreto", "Si elegiste el modo discreto."],
  ["tsr_mayor", "Que confirmaste ser mayor de 18 (un año)."],
  ["tsr_cuenta", "Tu sesión, si entrás a tu cuenta."],
] as const;

// Borrador (Brai, 13/12): revisar con un profesional (docs/11).
export default function Privacidad() {
  return (
    <LegalPage title="política de privacidad" crumb="Privacidad">
      <LegalSection id="p-responsable" title="Responsable">
        <p>
          El responsable de tus datos es <strong>{L.sellerName}</strong>, CUIT {L.cuit}, con
          domicilio en {L.address}. Cumplimos la Ley 25.326 de Protección de los Datos Personales.
        </p>
      </LegalSection>
      <LegalSection id="p-datos" title="Qué datos usamos">
        <ul>
          <li>
            Para tu compra: nombre, email, teléfono, dirección de entrega y código postal. No te
            pedimos DNI.
          </li>
          <li>
            Si creás una cuenta: tu email, tu nombre si lo cargás y tus preferencias. La contraseña
            se guarda cifrada: nadie puede leerla.
          </li>
          <li>Los datos de tu tarjeta los procesa Mercado Pago: nosotros no los vemos.</li>
        </ul>
      </LegalSection>
      <LegalSection id="p-para" title="Para qué">
        <p>
          Para preparar, cobrar y entregar tu pedido, avisarte cómo va y manejar tu cuenta. No te
          mandamos publicidad, no vendemos tus datos y no usamos píxeles de redes sociales.
        </p>
      </LegalSection>
      <LegalSection id="p-quien" title="Con quién se comparten">
        <ul>
          <li>
            Con el proveedor que despacha y el transporte: nombre, dirección y teléfono, solo para
            la entrega. Tu email no.
          </li>
          <li>Con Mercado Pago, si pagás por ahí.</li>
          <li>Con el servicio que manda los emails de tu pedido y de tu cuenta.</li>
          <li>
            Con los servicios donde funciona la tienda (servidores y base de datos), que pueden
            estar fuera del país.
          </li>
        </ul>
      </LegalSection>
      <LegalSection id="p-tiempo" title="Cuánto tiempo">
        <p>
          Guardamos los datos de tus pedidos lo que piden las normas fiscales y de consumo. Tu
          cuenta la podés borrar cuando quieras desde <Link href="/cuenta">Mi cuenta</Link>.
        </p>
      </LegalSection>
      <LegalSection id="p-cookies" title="Cookies">
        <p>
          Usamos solo cookies propias, necesarias para que la tienda funcione. Ninguna es de
          publicidad ni de terceros:
        </p>
        <ul>
          {COOKIES.map(([name, what]) => (
            <li key={name}>
              <strong>{name}</strong>: {what}
            </li>
          ))}
        </ul>
        <p>
          Medimos las visitas con las estadísticas de nuestro proveedor de hosting, sin cookies y
          sin datos personales. Las páginas de tu pedido, del checkout y de tu cuenta no se miden.
        </p>
      </LegalSection>
      <LegalSection id="p-derechos" title="Tus derechos">
        <p>
          Podés pedirnos acceder a tus datos, corregirlos, actualizarlos o borrarlos. Escribinos por
          WhatsApp y te respondemos.
        </p>
        <p>
          El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los
          mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un
          interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley
          Nº 25.326.
        </p>
        <p>
          La{" "}
          <a href={L.dataProtectionUrl} target="_blank" rel="noopener noreferrer">
            Agencia de Acceso a la Información Pública
          </a>
          , en su carácter de Órgano de Control de la Ley Nº 25.326, tiene la atribución de atender
          las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por
          incumplimiento de las normas vigentes en materia de protección de datos personales.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
