"use client";

import { useFormStatus } from "react-dom";
import { orderAction } from "@/app/panel/pedidos/actions";

export type OrderIntent =
  | "markPaid"
  | "cancel"
  | "deliverLocal"
  | "deliverEncargos"
  | "deliverSupplier"
  | "retryDispatch"
  | "resolve";

const LABEL: Record<OrderIntent, string> = {
  markPaid: "Marcar pagado",
  cancel: "Cancelar pedido",
  deliverLocal: "Marcar entregado",
  deliverEncargos: "Entregué lo encargado",
  deliverSupplier: "Llegó lo de SM",
  retryDispatch: "Reintentar envío a SM",
  resolve: "Resuelto",
};

const CONFIRM: Partial<Record<OrderIntent, (code: string) => string>> = {
  markPaid: (c) => `¿Confirmás que la transferencia de ${c} ya está en la cuenta?`,
  cancel: (c) => `¿Cancelar el pedido ${c}? Si estaba reservado, el stock se libera.`,
};

function Submit({ intent, primary }: { intent: OrderIntent; primary: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className={primary ? "p-btn" : "p-btn-sec"} type="submit" disabled={pending}>
      {pending ? "…" : LABEL[intent]}
    </button>
  );
}

/** Un botón = un formulario con la acción del pedido. Las destructivas piden confirmación. */
export function OrderButton({
  code,
  intent,
  back,
  primary = false,
}: {
  code: string;
  intent: OrderIntent;
  back: string;
  primary?: boolean;
}) {
  const ask = CONFIRM[intent];
  return (
    <form
      action={orderAction}
      onSubmit={(e) => {
        if (ask && !window.confirm(ask(code))) e.preventDefault();
      }}
    >
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="back" value={back} />
      <Submit intent={intent} primary={primary} />
    </form>
  );
}
