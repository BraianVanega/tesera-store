import Link from "next/link";
import { ProductCard } from "@/components/tienda/product";
import { categoryBySlug } from "@/lib/catalog/categories";
import { getCatalog, readZone } from "@/lib/shop/data";
import { productBadge } from "@/lib/shop/view";

/**
 * "Para acompañar": productos del frontmatter `related`, en ese orden. Los que no están publicados
 * se omiten; la disponibilidad la decide availability() según la zona elegida (docs/09).
 */
export async function RelatedProducts({ slugs }: { slugs: string[] }) {
  const zone = await readZone();
  const all = await getCatalog();
  const products = slugs.flatMap((s) => all.filter((p) => p.slug === s));
  if (products.length === 0) return null;
  const cat = categoryBySlug(products[0]!.category);
  return (
    <section aria-labelledby="relacionados" className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="relacionados" className="m-h2">
          para acompañar
        </h2>
        {cat && (
          <Link href={`/sex-shop/${cat.slug}`} className="t-link text-[15px] whitespace-nowrap">
            Ver {cat.name.toLowerCase()} →
          </Link>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 lg:grid-cols-4 lg:gap-4">
        {products.map((p) => (
          <ProductCard
            key={p.id}
            product={p}
            badge={productBadge(p, zone)}
            sizes="(min-width: 1024px) 22vw, 50vw"
          />
        ))}
      </div>
    </section>
  );
}
