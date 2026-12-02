import { Suspense } from "react";
import { MarginsEditor } from "@/components/panel/margins-editor";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { CATEGORIES } from "@/lib/catalog/categories";
import { DEFAULT_RULE } from "@/lib/catalog/curate";
import { db } from "@/lib/db";
import { loadRules } from "@/lib/panel/catalog";
import { requirePanelPage } from "@/lib/panel/session";

export default function MarginsPage() {
  return (
    <>
      <PanelTop current="margenes" />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Margins />
      </Suspense>
      <PanelTabs current="catalogo" owner />
    </>
  );
}

async function Margins() {
  await requirePanelPage("OWNER");
  const rules = await loadRules(db());
  const fields = [
    { key: DEFAULT_RULE, label: "General (sin categoría propia)", value: rules.defaultMarginPct },
    ...CATEGORIES.map((c) => ({
      key: c.slug,
      label: c.name,
      value: rules.marginPctByCategory[c.slug] ?? rules.defaultMarginPct,
    })),
  ];
  return (
    <main className="p-main">
      <h1 className="p-h1">márgenes</h1>
      <p className="p-hint">
        Precio de lista = costo de SM × (1 + margen) × 1,05 (comisión de MP). Los productos con
        margen propio o precio fijo no cambian por la categoría.
      </p>
      <MarginsEditor fields={fields} />
    </main>
  );
}
