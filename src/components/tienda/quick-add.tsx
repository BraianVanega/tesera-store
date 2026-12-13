"use client";

import { startTransition, useActionState, useOptimistic, useSyncExternalStore } from "react";
import { type StepState, stepCartAction } from "@/app/(tienda)/actions";
import { COOKIES } from "@/lib/shop/constants";
import { lineQty, parseCart } from "@/lib/shop/session";

/** Unidades de este producto en la cookie del carrito (es nuestra y legible desde el cliente). */
function cookieQty(id: string): number {
  const raw = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${COOKIES.cart}=`))
    ?.slice(COOKIES.cart.length + 1);
  let value: string | undefined;
  try {
    value = raw === undefined ? undefined : decodeURIComponent(raw);
  } catch {
    value = undefined;
  }
  return lineQty(parseCart(value), id);
}

const noSubscribe = () => () => {};

/**
 * Agregar desde la tarjeta (Brai, 13/12): un "+" sobre la foto; con el producto en el pedido pasa a
 * "−  n  +" para sumar o quitar sin entrar a la ficha. El "+" se apaga al llegar al stock de SM
 * (`max`). Va fuera del link de la tarjeta (un form no puede ir dentro de un <a>). El contador del
 * carrito de la cabecera se actualiza solo: la acción guarda la cookie.
 */
export function QuickAdd({
  productId,
  name,
  max,
}: {
  productId: string;
  name: string;
  max: number;
}) {
  const fromCookie = useSyncExternalStore(
    noSubscribe,
    () => cookieQty(productId),
    () => 0,
  );
  const [state, action, pending] = useActionState<StepState, FormData>(stepCartAction, {});
  const qty = state.qty ?? fromCookie;
  const [shown, setShown] = useOptimistic(qty);

  function step(delta: 1 | -1) {
    const form = new FormData();
    form.set("productId", productId);
    form.set("delta", String(delta));
    startTransition(() => {
      setShown((q) => Math.max(0, Math.min(max, q + delta)));
      action(form);
    });
  }

  const status = (
    <span aria-live="polite" className="sr-only">
      {state.error ?? (shown > 0 ? `${shown} en tu pedido` : "")}
    </span>
  );

  if (shown === 0) {
    return (
      <div className="m-qadd-form">
        <button
          type="button"
          onClick={() => step(1)}
          aria-label={`Agregar ${name} al carrito`}
          className="m-qadd"
          data-quick-add=""
        >
          <PlusIcon />
        </button>
        {status}
      </div>
    );
  }
  return (
    <div className="m-qadd-form">
      <div
        role="group"
        aria-label={`${name} en tu pedido`}
        className="m-qadd-step"
        aria-busy={pending}
      >
        <button type="button" onClick={() => step(-1)} aria-label={`Quitar uno de ${name}`}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M5 12h14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <span className="m-qadd-n" data-quick-qty="">
          {shown}
        </span>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={shown >= max}
          aria-label={`Sumar uno de ${name}`}
          title={shown >= max ? "No hay más unidades disponibles" : undefined}
        >
          <PlusIcon size={18} />
        </button>
      </div>
      {status}
    </div>
  );
}

function PlusIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path
        d="M12 5v14M5 12h14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
