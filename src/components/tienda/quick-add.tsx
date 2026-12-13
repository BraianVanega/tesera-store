"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { type AddState, addToCartAction } from "@/app/(tienda)/actions";

/**
 * Botón "+" de la tarjeta (Brai, 13/12): agrega 1 unidad sin salir de la página. Va encima de la
 * foto, fuera del link de la tarjeta (un form no puede ir dentro de un <a>). Al agregar muestra ✓
 * un momento; el contador del carrito se actualiza solo (la acción guarda la cookie).
 */
export function QuickAdd({ productId, name }: { productId: string; name: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const [state, action, pending] = useActionState<AddState, FormData>(async (prev, form) => {
    const r = await addToCartAction(prev, form);
    if (r.added) {
      setDone(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(false), 1800);
    }
    return r;
  }, {});
  const label = done ? `${name}: agregado al carrito` : `Agregar ${name} al carrito`;
  return (
    <form action={action} className="m-qadd-form">
      <input type="hidden" name="productId" value={productId} />
      <button
        type="submit"
        disabled={pending}
        aria-label={label}
        title={state.error ?? (done ? "Agregado" : "Agregar al carrito")}
        className={`m-qadd ${done ? "m-qadd-done" : ""}`}
        data-quick-add=""
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          {done ? (
            <path
              d="M5 12.5l4.5 4.5L19 7.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <path
              d="M12 5v14M5 12h14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
        </svg>
      </button>
      <span aria-live="polite" className="sr-only">
        {done ? "Agregado al carrito" : (state.error ?? "")}
      </span>
    </form>
  );
}
