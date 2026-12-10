import Link from "next/link";
import { Suspense } from "react";
import { PriceTable } from "@/components/panel/price-table";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { CATEGORIES, UNCATEGORIZED } from "@/lib/catalog/categories";
import { db } from "@/lib/db";
import { listAdminProducts } from "@/lib/panel/catalog";
import { filtersQuery, parseCatalogFilters, type CatalogFilters } from "@/lib/panel/catalog-forms";
import { requirePanelPage } from "@/lib/panel/session";

export default function PricesPage(props: PageProps<"/panel/catalogo/precios">) {
  return (
    <>
      <PanelTop current="precios" />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Prices {...props} />
      </Suspense>
      <PanelTabs current="catalogo" owner />
    </>
  );
}

const BASE = "/panel/catalogo/precios";

async function Prices({ searchParams }: PageProps<"/panel/catalogo/precios">) {
  await requirePanelPage("OWNER");
  const f = parseCatalogFilters(await searchParams);
  const { rows, total, pages } = await listAdminProducts(db(), f);

  return (
    <main className="p-main">
      <h1 className="p-h1">precios</h1>
      <p className="p-hint">
        Escribí el precio nuevo y mirá cómo queda el margen antes de guardar. El margen es sobre el
        costo de SM, ya descontada la comisión de MP; el $ es lo que ganás con tarjeta. El precio
        que pongas queda <strong>fijo</strong>: no se mueve si cambia el costo o el margen de la
        categoría (para volver al margen, entrá a la ficha).
      </p>

      <form className="flex flex-col gap-2" action={BASE}>
        <input
          className="p-input"
          type="search"
          name="q"
          defaultValue={f.q}
          placeholder="Buscar por nombre o SKU"
          aria-label="Buscar por nombre o SKU"
        />
        <div className="flex gap-2">
          <select className="p-select" name="cat" defaultValue={f.cat} aria-label="Categoría">
            <option value="">Todas las categorías</option>
            {CATEGORIES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
            <option value={UNCATEGORIZED}>Sin categoría</option>
          </select>
          {f.pub ? <input type="hidden" name="pub" value={f.pub} /> : null}
          {f.stock ? <input type="hidden" name="stock" value={f.stock} /> : null}
          {f.costo ? <input type="hidden" name="costo" value={f.costo} /> : null}
          {f.dest ? <input type="hidden" name="dest" value={f.dest} /> : null}
          <button className="p-btn" type="submit">
            Buscar
          </button>
        </div>
      </form>

      <div className="flex flex-wrap gap-2" aria-label="Filtros">
        <Toggle f={f} k="pub" on="si" label="Publicados" />
        <Toggle f={f} k="stock" on="si" label="Con stock" />
        <Toggle f={f} k="costo" on="nuevo" label="Costo nuevo de SM" />
        <Toggle f={f} k="dest" on="si" label="Destacados en la home" />
      </div>

      <p className="p-hint">{total === 1 ? "1 producto" : `${total} productos`}</p>

      {rows.length ? (
        <PriceTable
          // Otra página o filtro = tabla nueva (sin precios escritos de la anterior).
          key={filtersQuery(f, { page: f.page })}
          rows={rows.map((r) => ({
            id: r.id,
            name: r.name,
            sku: r.sku,
            price: r.price,
            fixed: r.fixed,
            cost: r.cost,
            minPrice: r.minPrice,
          }))}
        />
      ) : (
        <p className="p-card">No hay productos con esos filtros.</p>
      )}

      {pages > 1 ? (
        <nav className="flex items-center justify-between" aria-label="Páginas">
          {f.page > 1 ? (
            <Link className="p-chip" href={`${BASE}${filtersQuery(f, { page: f.page - 1 })}`}>
              ← Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="p-hint">
            Página {f.page} de {pages}
          </span>
          {f.page < pages ? (
            <Link className="p-chip" href={`${BASE}${filtersQuery(f, { page: f.page + 1 })}`}>
              Siguiente →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </main>
  );
}

function Toggle({
  f,
  k,
  on,
  label,
}: {
  f: CatalogFilters;
  k: "pub" | "stock" | "costo" | "dest";
  on: string;
  label: string;
}) {
  const active = f[k] === on;
  return (
    <Link
      className="p-chip"
      aria-pressed={active}
      href={`${BASE}${filtersQuery(f, { [k]: active ? "" : on })}`}
    >
      {label}
    </Link>
  );
}
