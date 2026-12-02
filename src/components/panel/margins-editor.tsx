"use client";

import { useActionState } from "react";
import { marginsAction, type MarginsState } from "@/app/panel/catalogo/actions";

type Field = { key: string; label: string; value: number };

/** Márgenes por categoría: primero "Ver cambios" (cuántos precios se mueven), después "Aplicar". */
export function MarginsEditor({ fields }: { fields: Field[] }) {
  const [state, action, pending] = useActionState<MarginsState, FormData>(marginsAction, {});
  const err = state.errors ?? {};

  return (
    <form action={action} className="flex flex-col gap-4">
      <section className="p-card">
        {fields.map((f) => (
          <label key={f.key} className="m-row items-center">
            <span>{f.label}</span>
            <span className="flex items-center gap-2">
              <input
                className="p-input"
                style={{ width: 88, textAlign: "right" }}
                name={f.key}
                inputMode="numeric"
                defaultValue={f.value}
                aria-label={`Margen ${f.label}`}
              />
              %
            </span>
            {err[f.key] ? <span className="p-error">{err[f.key]}</span> : null}
          </label>
        ))}
      </section>

      {state.preview ? (
        <p className="p-card" role="status">
          Cambiarían {state.preview.total} precios ({state.preview.published} publicados). Los de
          precio fijo no se tocan.
        </p>
      ) : null}
      {state.applied ? (
        <p className="p-card" role="status">
          Listo: {state.applied.repriced} precios recalculados ({state.applied.published}{" "}
          publicados). La tienda ya los muestra.
        </p>
      ) : null}

      <div className="flex gap-2">
        <button
          className="p-btn-sec"
          type="submit"
          name="intent"
          value="preview"
          disabled={pending}
        >
          Ver cambios
        </button>
        <button className="p-btn" type="submit" name="intent" value="apply" disabled={pending}>
          {pending ? "Aplicando…" : "Aplicar"}
        </button>
      </div>
    </form>
  );
}
