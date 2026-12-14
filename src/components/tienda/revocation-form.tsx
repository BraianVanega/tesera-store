"use client";

import { useActionState } from "react";
import { revocationAction } from "@/app/(tienda)/arrepentimiento/actions";

/** Formulario del botón de arrepentimiento: sin cuenta, con el código y el email o teléfono. */
export function RevocationForm() {
  const [state, action, pending] = useActionState(revocationAction, {});
  if (state.requestCode) {
    return (
      <div role="status" className="m-box flex flex-col gap-2 lg:!p-7">
        <span className="m-eyebrow">{state.already ? "ya lo teníamos" : "listo"}</span>
        <p className="m-0 text-[17px] leading-[1.6]">
          {state.already
            ? "Ya habías pedido el arrepentimiento de esta compra."
            : "Recibimos tu pedido de arrepentimiento."}{" "}
          Tu código de trámite es <strong>{state.requestCode}</strong>.
        </p>
        <p className="m-0 text-[15px] text-text-2">
          Te escribimos dentro de las 24 h, al email o teléfono de la compra, para coordinar la
          devolución. No tiene costo para vos.
        </p>
      </div>
    );
  }
  const v = state.values;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error && (
        <p role="alert" className="m-box m-0 !text-[15px] font-medium">
          {state.error}
        </p>
      )}
      <label className="c-label">
        Código del pedido
        <input
          name="code"
          className="t-input uppercase"
          placeholder="TS-7K3QX9"
          autoComplete="off"
          required
          defaultValue={v?.code}
        />
        <span className="text-xs font-normal text-text-2">
          Está en el email de tu compra y en la página de tu pedido.
        </span>
      </label>
      <label className="c-label">
        Email o teléfono de la compra
        <input
          name="contact"
          className="t-input"
          autoComplete="email"
          required
          defaultValue={v?.contact}
        />
      </label>
      <label className="c-label">
        Motivo (opcional)
        <textarea
          name="reason"
          className="t-input min-h-24 py-3"
          maxLength={500}
          defaultValue={v?.reason}
        />
      </label>
      <button type="submit" className="m-pill min-h-12" disabled={pending}>
        {pending ? "Enviando…" : "Pedir el arrepentimiento"}
      </button>
    </form>
  );
}
