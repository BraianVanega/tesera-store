"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { syncDiscreetAction } from "@/app/(tienda)/cuenta/actions";
import { EyeIcon } from "@/components/ui/icons";
import { MaskMark } from "./mask-mark";
import { discreteGuard } from "@/lib/discrete/guard";
import { COOKIES, COOKIE_MAX_AGE, DISCRETE } from "@/lib/shop/constants";

// El estado vive en <html data-theme> (lo pone el script inline antes de pintar); acá solo se lee.
function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
const isDiscrete = () => document.documentElement.getAttribute("data-theme") === "discreto";

export function useDiscrete(): boolean {
  return useSyncExternalStore(subscribe, isDiscrete, () => false);
}

function writeCookie(name: string, value: string | null) {
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie =
    value === null
      ? `${name}=; path=/; max-age=0; samesite=lax${secure}`
      : `${name}=${value}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax${secure}`;
}

/**
 * Prende/apaga el modo discreto. La cookie es propia y no sale del sitio. Con sesión del club,
 * además queda guardado en la cuenta (sin sesión, la acción no hace nada).
 */
export function setDiscrete(on: boolean) {
  writeCookie(COOKIES.discrete, on ? "1" : null);
  discreteGuard(on, DISCRETE.neutralTitle);
  syncDiscreetAction(on).catch(() => {});
}

const cookieOn = () => document.cookie.split("; ").some((c) => c === `${COOKIES.discrete}=1`);

/**
 * El script inline solo corre en la carga completa. Si el servidor cambió la cookie (por ejemplo
 * al entrar a una cuenta que tiene guardado el modo discreto), se aplica en cada navegación.
 * Va dentro de <Suspense> (lee la URL).
 */
export function DiscreteSync() {
  const pathname = usePathname();
  useEffect(() => {
    const want = cookieOn();
    if (want !== isDiscrete()) discreteGuard(want, DISCRETE.neutralTitle);
  }, [pathname]);
  return null;
}

/**
 * Antifaz flotante (Brai, 13/12): prende y apaga el modo discreto desde cualquier página. En el
 * celular es un círculo con el antifaz; en la compu, una píldora con el antifaz y el texto. Con el
 * modo prendido, el antifaz pasa a tonos neutros. Va abajo a la izquierda (a la derecha están los
 * "+" de las tarjetas) y en el carrito y el checkout sube para no tapar la barra fija.
 */
/** Páginas con barra fija abajo (botón de pagar): el antifaz sube para no taparla. */
const RAISED = new Set(["/carrito", "/checkout"]);

export function DiscreteFab() {
  const on = useDiscrete();
  const pathname = usePathname();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Modo discreto"
      title={on ? "Volver al modo normal" : "Modo discreto"}
      className={RAISED.has(pathname) ? "m-fab m-fab-up" : "m-fab"}
      data-discrete-fab=""
      onClick={() => setDiscrete(!on)}
    >
      <MaskMark className="m-fab-mask" />
      <span className="m-fab-text" aria-hidden="true">
        {on ? "modo normal" : "modo discreto"}
      </span>
    </button>
  );
}

/** Botón del banner de la home: invita a probar el modo discreto (o a salir, si ya está prendido). */
export function DiscreteTry() {
  const on = useDiscrete();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="m-pill self-start lg:self-end"
      onClick={() => setDiscrete(!on)}
    >
      <EyeIcon size={20} slashed={on} />
      {on ? "volver al modo normal" : "probar el modo discreto"}
    </button>
  );
}
