"use client";

import { useActionState } from "react";
import { componentsAction, createComboAction, type ComboState } from "@/app/panel/catalogo/actions";

const HELP = "Un producto por línea: SKU de SM y cantidad. Ej.: C9018 1";

/** Alta de un combo (queda sin publicar; precio, fotos y publicación se ven en su ficha). */
export function NewComboForm({ categories }: { categories: { slug: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ComboState, FormData>(createComboAction, {});
  const err = state.errors ?? {};
  const v = state.values ?? {};
  return (
    <form action={action} className="p-card flex flex-col gap-3">
      <label className="p-label">
        Nombre en la tienda
        <input
          className="p-input"
          name="name"
          defaultValue={v.name}
          maxLength={120}
          required
          placeholder="Combo noche de a dos"
        />
        {err.name ? <span className="p-error">{err.name}</span> : null}
      </label>
      <label className="p-label">
        Categoría
        <select
          className="p-select"
          name="category"
          key={v.category}
          defaultValue={v.category || "parejas"}
        >
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        {err.category ? <span className="p-error">{err.category}</span> : null}
      </label>
      <label className="p-label">
        Productos del combo
        <textarea
          className="p-textarea"
          name="components"
          defaultValue={v.components}
          rows={4}
          required
          placeholder={"C9018 1\nGEL80 2"}
        />
        <span className="p-hint">{HELP}</span>
        {err.components ? <span className="p-error">{err.components}</span> : null}
      </label>
      <button className="p-btn" type="submit" disabled={pending}>
        {pending ? "Creando…" : "Crear combo"}
      </button>
    </form>
  );
}

/** Cambiar los productos de un combo existente (recalcula el precio si no es fijo). */
export function ComponentsForm({ id, value }: { id: string; value: string }) {
  const [state, action, pending] = useActionState<ComboState, FormData>(componentsAction, {});
  const err = state.errors ?? {};
  const current = state.values?.components ?? value;
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="p-label">
        Cambiar productos
        <textarea
          className="p-textarea"
          name="components"
          rows={4}
          defaultValue={current}
          required
        />
        <span className="p-hint">{HELP}</span>
        {err.components ? <span className="p-error">{err.components}</span> : null}
      </label>
      {state.ok ? (
        <p className="p-hint" role="status">
          Guardado. El costo, el stock y el precio ya están recalculados.
        </p>
      ) : null}
      <button className="p-btn-sec" type="submit" disabled={pending}>
        {pending ? "Guardando…" : "Guardar productos"}
      </button>
    </form>
  );
}
