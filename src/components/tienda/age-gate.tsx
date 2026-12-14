"use client";

import { useState, useSyncExternalStore } from "react";
import { MaskMark } from "./mask-mark";

/** Cookie propia (docs/07): solo recuerda que la persona confirmó ser mayor de 18. Un año. */
export const AGE_COOKIE = "tsr_mayor";
const LEAVE_URL = "https://www.google.com";

const noop = () => () => {};
const hasCookie = () => document.cookie.split("; ").some((c) => c === `${AGE_COOKIE}=1`);

/**
 * Aviso de edad la primera vez (Brai, 13/12). Se arma solo en el navegador: el HTML del servidor
 * trae la página completa (Google la sigue leyendo) y nunca un cartel que parpadee para quien
 * ya confirmó. `<dialog>` modal: el resto de la página queda inerte y el foco adentro.
 */
export function AgeGate() {
  const confirmed = useSyncExternalStore(noop, hasCookie, () => true);
  const [accepted, setAccepted] = useState(false);
  if (confirmed || accepted) return null;

  function accept() {
    document.cookie = `${AGE_COOKIE}=1; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
    setAccepted(true);
  }

  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => e.preventDefault()}
      aria-labelledby="age-title"
      aria-describedby="age-text"
      className="m-age"
    >
      <MaskMark className="m-age-mask" />
      <h2 id="age-title" className="m-h3">
        Solo para mayores de 18
      </h2>
      <p id="age-text" className="m-p">
        Tésera es una tienda de bienestar íntimo para adultos. ¿Tenés 18 años o más?
      </p>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <button type="button" className="m-pill" onClick={accept} autoFocus>
          Sí, tengo 18 o más
        </button>
        <a href={LEAVE_URL} className="m-pill m-pill-ghost">
          No, salir
        </a>
      </div>
    </dialog>
  );
}
