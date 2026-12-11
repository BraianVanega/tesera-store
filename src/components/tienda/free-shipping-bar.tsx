import type { CSSProperties } from "react";
import type { FreeShippingView } from "@/lib/shop/cart-view";
import { MaskMark } from "./mask-mark";

/**
 * Barra de envío gratis (Brai, 11/12): se llena hacia el antifaz, que se va coloreando de
 * izquierda a derecha con el avance. Al llegar, el antifaz queda completo. Sin JS: el avance
 * viene del servidor y la transición es CSS.
 */
export function FreeShippingBar({
  view,
  note = true,
  className = "",
}: {
  view: Extract<FreeShippingView, { kind: "bar" }>;
  note?: boolean;
  className?: string;
}) {
  const style = { "--fs": `${view.pct}%` } as CSSProperties;
  return (
    <div
      className={`fs flex flex-col gap-2.5 ${view.isFree ? "fs-done" : ""} ${className}`}
      style={style}
    >
      <span className="text-[15px] font-semibold" aria-live="polite">
        {view.text}
      </span>
      <div className="fs-row">
        <div
          className="fs-track"
          role="progressbar"
          aria-label="Progreso hacia el envío gratis"
          aria-valuemin={0}
          aria-valuemax={view.threshold}
          aria-valuenow={view.base}
          aria-valuetext={view.text}
        >
          <span className="fs-fill" />
        </div>
        <span className="fs-mask">
          <MaskMark className="fs-mask-base" />
          <MaskMark className="fs-mask-color" />
        </span>
      </div>
      {note && <span className="text-xs text-text-2">{view.note}</span>}
    </div>
  );
}
