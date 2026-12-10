import Link from "next/link";
import { Suspense } from "react";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { CATEGORIES, UNCATEGORIZED } from "@/lib/catalog/categories";
import { db } from "@/lib/db";
import { QuickPrice } from "@/components/panel/quick-price";
import type { PricingRules } from "@/lib/catalog/curate";
import { listAdminProducts, loadRules, type AdminRow } from "@/lib/panel/catalog";
import { filtersQuery, parseCatalogFilters, type CatalogFilters } from "@/lib/panel/catalog-forms";
import { requirePanelPage } from "@/lib/panel/session";
import { bulkAction } from "./actions";

export default function CatalogPage(props: PageProps<"/panel/catalogo">) {
  return (
    <>
      <PanelTop current="productos" />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Catalog {...props} />
      </Suspense>
      <PanelTabs current="catalogo" owner />
    </>
  );
}

const categoryName = (slug: string) =>
  CATEGORIES.find((c) => c.slug === slug)?.name ?? "Sin categoría";

async function Catalog({ searchParams }: PageProps<"/panel/catalogo">) {
  await requirePanelPage("OWNER");
  const sp = await searchParams;
  const f = parseCatalogFilters(sp);
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 300) : null;
  const [{ rows, total, pages }, rules] = await Promise.all([
    listAdminProducts(db(), f),
    loadRules(db()),
  ]);
  const here = filtersQuery(f, { page: f.page });

  return (
    <main className="p-main">
      <div className="flex items-center justify-between gap-3">
        <h1 className="p-h1">catálogo</h1>
        <Link className="p-chip" href="/panel/catalogo/combo">
          + Nuevo combo
        </Link>
      </div>
      {msg ? (
        <p className="p-card" role="status">
          {msg}
        </p>
      ) : null}

      <form className="flex flex-col gap-2" action="/panel/catalogo">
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
        <Toggle f={f} k="pub" on="no" label="Borradores" />
        <Toggle f={f} k="stock" on="si" label="Con stock" />
        <Toggle f={f} k="costo" on="nuevo" label="Costo nuevo de SM" />
        <Toggle f={f} k="dest" on="si" label="Destacados en la home" />
      </div>

      <p className="p-hint">
        {total === 1 ? "1 producto" : `${total} productos`} · tocá el precio para cambiarlo
      </p>

      <form action={bulkAction} className="flex flex-col gap-2">
        <input type="hidden" name="back" value={here} />
        {rows.map((r) => (
          <Row key={r.id} r={r} rules={rules} />
        ))}
        {rows.length ? (
          <div className="p-bulk">
            <span className="p-hint">Con los elegidos:</span>
            <select
              className="p-select"
              name="action"
              aria-label="Acción"
              style={{ width: "auto" }}
            >
              <option value="publish">Publicar</option>
              <option value="unpublish">Despublicar</option>
              <option value="feature">Destacar en la home</option>
              <option value="unfeature">Quitar de destacados</option>
              <option value="suggested">Usar categoría sugerida</option>
              <option value="category">Cambiar categoría a…</option>
            </select>
            <select
              className="p-select"
              name="category"
              aria-label="Nueva categoría"
              style={{ width: "auto" }}
            >
              {CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
            <button className="p-btn" type="submit">
              Aplicar
            </button>
          </div>
        ) : (
          <p className="p-card">No hay productos con esos filtros.</p>
        )}
      </form>

      {pages > 1 ? (
        <nav className="flex items-center justify-between" aria-label="Páginas">
          {f.page > 1 ? (
            <Link
              className="p-chip"
              href={`/panel/catalogo${filtersQuery(f, { page: f.page - 1 })}`}
            >
              ← Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="p-hint">
            Página {f.page} de {pages}
          </span>
          {f.page < pages ? (
            <Link
              className="p-chip"
              href={`/panel/catalogo${filtersQuery(f, { page: f.page + 1 })}`}
            >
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
      href={`/panel/catalogo${filtersQuery(f, { [k]: active ? "" : on })}`}
    >
      {label}
    </Link>
  );
}

function Row({ r, rules }: { r: AdminRow; rules: PricingRules }) {
  return (
    <div className="p-row">
      <input
        className="p-check"
        type="checkbox"
        name="ids"
        value={r.id}
        aria-label={`Elegir ${r.name}`}
      />
      {r.image ? (
        // Fotos de nuestro storage; en el panel no hace falta next/image.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="p-thumb" src={r.image} alt="" loading="lazy" />
      ) : (
        <span className={`p-thumb ${r.silhouette}`} aria-hidden="true" />
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <Link href={`/panel/catalogo/${r.id}`} className="flex min-w-0 flex-col gap-1">
          <span className="truncate font-semibold">{r.name}</span>
          <span className="p-hint truncate">
            {r.sku ?? "sin SKU"} · {categoryName(r.category)}
            {r.suggested ? ` → sugerida: ${categoryName(r.suggested)}` : ""}
          </span>
        </Link>
        <QuickPrice
          id={r.id}
          name={r.name}
          category={r.category}
          price={r.price}
          marginPct={r.marginPct}
          fixedPrice={r.fixedPrice}
          cost={r.cost}
          minPrice={r.minPrice}
          profit={r.profit}
          rules={rules}
        />
        <span className="flex flex-wrap items-center gap-1 text-sm">
          <span className={`p-badge ${r.published ? "on" : ""}`}>
            {r.published ? "publicado" : "borrador"}
          </span>
          {r.featured ? <span className="p-badge on">destacado</span> : null}
          {r.stockState === "agotado" ? <span className="p-badge">agotado en SM</span> : null}
          {r.costChanged ? <span className="p-badge warn">costo nuevo</span> : null}
        </span>
      </div>
    </div>
  );
}
