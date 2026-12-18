import Link from "next/link";
import { imageSrc } from "@/lib/catalog/image-src";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ComponentsForm } from "@/components/panel/combo-forms";
import { ProductEditor } from "@/components/panel/product-editor";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { CATEGORIES } from "@/lib/catalog/categories";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { getAdminProduct } from "@/lib/panel/catalog";
import { requirePanelPage } from "@/lib/panel/session";
import { formatMoney } from "@/lib/shop/format";

export default function ProductPage(props: PageProps<"/panel/catalogo/[id]">) {
  return (
    <>
      <PanelTop current="productos" />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <Product {...props} />
      </Suspense>
      <PanelTabs current="catalogo" owner />
    </>
  );
}

async function Product({ params }: PageProps<"/panel/catalogo/[id]">) {
  await requirePanelPage("OWNER");
  const { id } = await params;
  const data = id.length <= 40 ? await getAdminProduct(db(), id) : null;
  if (!data) notFound();
  const { product: p, rules, cost, offer } = data;

  return (
    <main className="p-main">
      <Link className="p-hint" href="/panel/catalogo">
        ← Volver al catálogo
      </Link>
      <div className="flex gap-3">
        {p.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="p-thumb"
            style={{ width: 96, height: 96 }}
            src={imageSrc(p.images[0])}
            alt=""
          />
        ) : null}
        <div className="flex min-w-0 flex-col gap-1">
          <span className="p-eyebrow">{offer?.supplierSku ?? "sin SKU"}</span>
          <h1 className="p-h1" style={{ textTransform: "none", fontSize: 22 }}>
            {p.name}
          </h1>
          {p.published ? (
            <Link className="p-hint" href={`/producto/${p.slug}`} target="_blank">
              Ver en la tienda ↗
            </Link>
          ) : null}
        </div>
      </div>

      {/* En escritorio: el editor a la izquierda y los datos de SM al costado. */}
      <div className="p-detail">
        <div className="p-aside">
          {data.isCombo ? (
            <section className="p-card" aria-label="Productos del combo">
              <h2 className="p-eyebrow">productos del combo</h2>
              {data.components.map((c) => (
                <div className="m-row" key={c.id}>
                  <span className="m-row-k">
                    {c.quantity} × <Link href={`/panel/catalogo/${c.id}`}>{c.name}</Link>
                    <span className="p-hint"> · {c.sku ?? "sin SKU"}</span>
                  </span>
                  <span>
                    {c.cost != null ? formatMoney(c.cost * c.quantity) : "—"} · stock {c.stock}
                  </span>
                </div>
              ))}
              <p className="p-hint">
                Sin fotos propias, la tienda muestra las de estos productos. A SM se le piden por
                separado, en el mismo envío.
              </p>
              <ComponentsForm
                id={p.id}
                value={data.components.map((c) => `${c.sku ?? "?"} ${c.quantity}`).join("\n")}
              />
            </section>
          ) : null}

          <section className="p-card" aria-label="Proveedor">
            <div className="m-row">
              <span className="m-row-k">{data.isCombo ? "Costo SM (suma)" : "Costo SM"}</span>
              <strong>{cost != null ? formatMoney(cost) : "—"}</strong>
            </div>
            <div className="m-row">
              <span className="m-row-k">{data.isCombo ? "Combos disponibles" : "Stock SM"}</span>
              <span>
                {offer ? `${offer.stock} · ${offer.stockState ?? "sin dato"}` : "sin oferta de SM"}
              </span>
            </div>
            {p.localStock ? (
              <div className="m-row">
                <span className="m-row-k">Stock propio</span>
                <span>{p.localStock.quantity}</span>
              </div>
            ) : null}
            {data.costChanged ? (
              <p className="p-error">
                SM cambió el costo: el precio se calculó con {formatMoney(p.pricedCost ?? 0)}.
                Guardá para recalcularlo (o revisá el precio fijo).
              </p>
            ) : null}
          </section>
        </div>

        <div className="p-detail-main">
          <ProductEditor
            product={{
              id: p.id,
              name: p.name,
              description: p.description ?? "",
              category: p.category,
              marginPct: p.marginPct,
              fixedPrice: p.fixedPrice,
              isConsumable: p.isConsumable,
              published: p.published,
              featured: p.featured,
            }}
            cost={cost}
            suggestedPrice={data.suggestedPrice}
            minPrice={data.minPrice}
            suggested={data.suggested}
            rules={rules}
            categories={CATEGORIES.map((c) => ({ slug: c.slug, name: c.name }))}
            fees={{
              mpFeePct: config.listPrice.mpFeePct,
              smDropshipFee: config.smDropshipFeePerOrder,
            }}
          />
        </div>
      </div>
    </main>
  );
}
