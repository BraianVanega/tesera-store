"use client";

import { useState, useSyncExternalStore } from "react";

/** Piezas interactivas de /pedido/[code]: cuenta regresiva y copiar. */

function remaining(dueAt: string, now: number) {
  const ms = Math.max(0, Date.parse(dueAt) - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

/** Reloj de 1 s compartido; en el servidor (y antes de hidratar) no hay hora: `null`. */
const clock = {
  subscribe(cb: () => void) {
    const t = setInterval(cb, 1000);
    return () => clearInterval(t);
  },
  snapshot: () => Math.floor(Date.now() / 1000) * 1000,
  server: () => null,
};

export function Countdown({ dueAt, fallback }: { dueAt: string; fallback: string }) {
  const now = useSyncExternalStore(clock.subscribe, clock.snapshot, clock.server);
  // Sin JS (o antes de hidratar) se muestra la hora límite.
  return (
    <span className="font-mono text-[28px] font-semibold tabular-nums" aria-live="off">
      {now === null ? fallback : remaining(dueAt, now)}
    </span>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="m-pill m-pill-ghost min-h-11 !px-4 !text-sm"
      aria-label={`Copiar ${label.toLowerCase()}`}
      onClick={async () => {
        await navigator.clipboard?.writeText(value).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      <span aria-live="polite">{copied ? "Copiado" : "Copiar"}</span>
    </button>
  );
}
