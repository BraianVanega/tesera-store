import Image from "next/image";
import Link from "next/link";
import type { CatalogProduct } from "@/lib/catalog/queries";
import type { ProductBadge } from "@/lib/shop/view";
import { maxSellable } from "@/lib/domain/cart";
import { formatMoney } from "@/lib/shop/format";
import { MAX_LINE_QTY } from "@/lib/shop/session";
import { QuickAdd } from "./quick-add";

const AMBIENT = new Set(["sh-glow", "sh-night", "sh-skin"]);

/** Las siluetas "de ambiente" son para categorías; un producto sin foto usa la forma genérica. */
export function productShape(silhouette: string): string {
  return AMBIENT.has(silhouette) ? "sh-x" : silhouette;
}

/** Foto a sangre sobre gris cálido; sin fotos reales, la silueta CSS del diseño. */
export function ProductMedia({
  product,
  image = 0,
  aspect = "aspect-[4/5]",
  sizes,
  priority = false,
  children,
}: {
  product: Pick<CatalogProduct, "name" | "images" | "silhouette">;
  image?: number;
  aspect?: string;
  sizes: string;
  priority?: boolean;
  children?: React.ReactNode;
}) {
  const img = product.images[image];
  return (
    <div className={img ? "m-ph-img" : productShape(product.silhouette)}>
      <div className={`m-ph ${aspect}`}>
        <div className="m-ph-in">
          {img && (
            <Image
              src={img.url}
              alt={product.name}
              data-product-img=""
              fill
              sizes={sizes}
              priority={priority}
            />
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Badge({ badge, className = "" }: { badge: ProductBadge; className?: string }) {
  return <span className={`b b-${badge.kind} ${className}`}>{badge.text}</span>;
}

/**
 * Tarjeta de producto (Brai, 11/12): cada una en su recuadro gris cálido para que se distingan,
 * foto, nombre (máx. 2 líneas) y un solo precio. Sin descripción. Con stock, botón "+" sobre la
 * foto para agregar sin entrar a la ficha (Brai, 13/12): va al lado del link, no adentro.
 */
export function ProductCard({
  product,
  badge,
  sizes = "(min-width: 1024px) 25vw, 276px",
  className = "",
}: {
  product: CatalogProduct;
  badge: ProductBadge;
  sizes?: string;
  className?: string;
}) {
  return (
    <div className={`p-card relative ${className}`}>
      <Link
        href={`/producto/${product.slug}`}
        className={`flex h-full flex-col gap-3 rounded-[22px] bg-surface p-2 pb-4 text-text no-underline lg:p-2.5 lg:pb-5 ${badge.available ? "" : "opacity-70"}`}
      >
        <ProductMedia product={product} sizes={sizes}>
          <span className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1.5 lg:top-3 lg:left-3">
            <Badge badge={badge} />
            {product.lowStock && badge.available && (
              <span className="b b-envio">Últimas unidades</span>
            )}
          </span>
          <span className="m-quick max-lg:!hidden">ver opciones</span>
        </ProductMedia>
        <div className="flex flex-1 flex-col gap-1.5 px-1.5 lg:px-2">
          <span className="line-clamp-2 text-[15px] leading-snug font-medium lowercase first-letter:uppercase lg:text-base">
            {product.name}
          </span>
          {badge.available && (
            <span className="mt-auto text-[17px] font-semibold lg:text-lg">
              {formatMoney(product.price)}
            </span>
          )}
        </div>
      </Link>
      {badge.available && (
        <div className="m-qadd-zone">
          <QuickAdd
            productId={product.id}
            name={product.name}
            max={maxSellable(product.availabilityInput, MAX_LINE_QTY)}
          />
        </div>
      )}
    </div>
  );
}

export function ProductGridSkeleton({
  count = 4,
  cols = "grid-cols-2 lg:grid-cols-4",
}: {
  count?: number;
  cols?: string;
}) {
  return (
    <div className={`grid gap-3 lg:gap-4 ${cols}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <div className="m-ph aspect-[4/5] animate-pulse" />
          <div className="mx-auto h-4 w-2/3 rounded-full bg-surface" />
          <div className="mx-auto h-4 w-1/2 rounded-full bg-surface" />
        </div>
      ))}
    </div>
  );
}
