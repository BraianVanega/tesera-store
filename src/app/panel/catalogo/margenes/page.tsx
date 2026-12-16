import { Suspense } from "react";
import { recalcFreeShippingAction } from "../actions";
import { MarginsEditor } from "@/components/panel/margins-editor";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { CATEGORIES } from "@/lib/catalog/categories";
import { DEFAULT_RULE } from "@/lib/catalog/curate";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { loadRules } from "@/lib/panel/catalog";
import { loadFreeShippingRecord } from "@/lib/shop/free-shipping-store";
import { formatMoney } from "@/lib/shop/format";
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
      <FreeShippingCard />
    </main>
  );
}

const fmtDate = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  dateStyle: "short",
  timeStyle: "short",
});

/** Envío gratis calculado (Brai, 11/12): montos, de dónde salen y recálculo a mano. */
async function FreeShippingCard() {
  const r = await loadFreeShippingRecord(db());
  const t = r?.thresholds ?? config.freeShipping;
  const rows = [
    ["CABA", "CABA"],
    ["GBA", "GBA"],
    ["INTERIOR", "Resto del país"],
  ] as const;
  return (
    <section className="p-card" aria-labelledby="h-free" style={{ gap: 8 }}>
      <h2 id="h-free" className="p-section">
        Envío gratis
      </h2>
      {rows.map(([k, label]) => (
        <div key={k} className="m-row">
          <span>
            {label}
            {r?.costs[k] != null ? (
              <span className="p-hint"> · envío {formatMoney(r.costs[k])}</span>
            ) : null}
          </span>
          <strong>{t[k] != null ? `desde ${formatMoney(t[k])}` : "sin envío gratis"}</strong>
        </div>
      ))}
      <p className="p-hint">
        {r
          ? `Calculado el ${fmtDate.format(new Date(r.computedAt))} con margen típico ${r.marginPct ?? "—"} %. `
          : "Todavía no se calculó: se usan los montos de respaldo. "}
        {config.freeShippingRule.fixedAmount != null
          ? `El monto es fijo: ${formatMoney(config.freeShippingRule.fixedAmount)} en todo el país. No cambia con los márgenes.`
          : `Cada pedido gratis deja al menos ${config.freeShippingRule.floorPct} % de ganancia después del envío más barato y el cargo de SM. Se recalcula solo todos los días y al aplicar márgenes.`}
      </p>
      <form action={recalcFreeShippingAction}>
        <button type="submit" className="p-btn-sec">
          Recalcular ahora
        </button>
      </form>
    </section>
  );
}
