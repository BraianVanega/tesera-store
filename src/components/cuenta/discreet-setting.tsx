"use client";

import { setDiscrete, useDiscrete } from "@/components/tienda/discrete";
import { EyeIcon } from "@/components/ui/icons";

/** Preferencia de modo discreto en /cuenta: se guarda en la cuenta y en este dispositivo. */
export function DiscreetSetting() {
  const on = useDiscrete();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="m-pill m-pill-ghost min-h-12 self-start"
      onClick={() => setDiscrete(!on)}
    >
      <EyeIcon size={20} slashed={on} />
      {on ? "Modo discreto prendido" : "Modo discreto apagado"}
    </button>
  );
}
