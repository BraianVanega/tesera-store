"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sendOrderEmail } from "@/lib/email/send";
import { db } from "@/lib/db";
import {
  deliverEncargos,
  deliverLocal,
  deliverSupplier,
  resolveAttention,
} from "@/lib/orders/fulfill";
import { smClient } from "@/lib/sm/server";
import { dispatchOrder } from "@/lib/sm/dispatch";
import { readOrderAction } from "@/lib/panel/order-forms";
import { cancelFromPanel, markTransferPaid, orderIdByCode } from "@/lib/panel/orders";
import { requirePanelAction } from "@/lib/panel/session";

/**
 * Una sola acción para los botones de un pedido (Hoy y detalle). Orden fijo: permiso (OPERATOR
 * alcanza) → Zod → función de dominio (relee el estado y deja AuditLog) → vuelve con un mensaje.
 */
export async function orderAction(form: FormData): Promise<void> {
  const user = await requirePanelAction("OPERATOR");
  const parsed = readOrderAction(form);
  if (!parsed.success) redirect("/panel/hoy?msg=" + encodeURIComponent("Acción inválida."));
  const { code, intent, back } = parsed.data;
  const database = db();
  const sm = smClient();
  const dispatch = sm ? (id: string) => dispatchOrder(database, sm, id) : undefined;

  let message: string;
  if (intent === "markPaid") {
    const r = await markTransferPaid(database, code, user.id, dispatch);
    message = r.message;
    if (r.ok) {
      after(async () => {
        const id = await orderIdByCode(database, code);
        if (id) await sendOrderEmail(database, id, "paid");
      });
    }
    updateTag("catalog"); // vendió stock propio: cambia la disponibilidad
  } else if (intent === "cancel") {
    message = (await cancelFromPanel(database, code, user.id)).message;
    updateTag("catalog"); // liberó o devolvió stock
  } else {
    const id = await orderIdByCode(database, code);
    if (!id) message = "No existe ese pedido.";
    else if (intent === "retryDispatch") {
      if (!dispatch) message = "Falta configurar SM (SM_API_KEY).";
      else {
        try {
          const r = await dispatch(id);
          message =
            r.status === "dispatched"
              ? "Despachado a SM."
              : r.status === "needs-data"
                ? `Faltan datos para SM: ${r.missing.join(", ")}.`
                : "No había nada para despachar.";
        } catch {
          message = "SM no respondió. Se reintenta solo cada hora.";
        }
      }
    } else {
      const fn = {
        deliverLocal,
        deliverEncargos,
        deliverSupplier,
        resolve: resolveAttention,
      }[intent];
      const r = await fn(database, id, user.id);
      message = r.ok
        ? intent === "resolve"
          ? "Listo, sin marca de atención."
          : r.delivered
            ? "Pedido entregado."
            : "Marcado. Falta entregar el resto del pedido."
        : r.error;
    }
  }
  const url = new URL(back, "http://panel.local");
  url.searchParams.set("msg", message);
  redirect(`${url.pathname}${url.search}`);
}
