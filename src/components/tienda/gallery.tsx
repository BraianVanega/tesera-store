"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { CatalogProduct } from "@/lib/catalog/queries";
import { CloseIcon } from "@/components/ui/icons";
import { ProductMedia } from "./product";

const DESKTOP = "(min-width: 1024px)";
const MAX_THUMBS = 4;

/**
 * Fotos de la ficha. En desktop, la miniatura tocada pasa a ser la foto principal; en el celular
 * (y al tocar la principal en cualquier pantalla) se abre un visor a pantalla completa para
 * deslizar entre las fotos. `<dialog>` modal: foco adentro, Esc cierra.
 */
export function ProductGallery({
  product,
}: {
  product: Pick<CatalogProduct, "name" | "images" | "silhouette">;
}) {
  const [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const thumbs = product.images.length > 1 ? product.images.slice(0, MAX_THUMBS) : [];
  const hasPhotos = product.images.length > 0;

  function open(i: number) {
    const d = dialog.current;
    if (!d || !hasPhotos) return;
    setShown(i);
    d.showModal();
    const s = strip.current;
    if (s) s.scrollTo({ left: i * s.clientWidth, behavior: "instant" });
  }

  function pickThumb(i: number) {
    if (window.matchMedia(DESKTOP).matches) setActive(i);
    else open(i);
  }

  function onScroll() {
    const s = strip.current;
    if (s && s.clientWidth) setShown(Math.round(s.scrollLeft / s.clientWidth));
  }

  function go(delta: number) {
    const s = strip.current;
    if (!s) return;
    const i = Math.min(Math.max(shown + delta, 0), product.images.length - 1);
    s.scrollTo({ left: i * s.clientWidth, behavior: "smooth" });
  }

  return (
    <div
      className={thumbs.length ? "grid gap-2.5 lg:grid-cols-[96px_minmax(0,1fr)] lg:gap-3.5" : ""}
    >
      <div className="lg:order-2">
        {hasPhotos ? (
          <button
            type="button"
            onClick={() => open(active)}
            aria-label="Ver fotos en grande"
            className="block w-full cursor-zoom-in rounded-[22px] border-0 bg-transparent p-0"
          >
            <ProductMedia
              product={product}
              image={active}
              aspect="aspect-square lg:aspect-[4/5]"
              sizes="(min-width: 1024px) 50vw, 100vw"
              priority
            />
          </button>
        ) : (
          <ProductMedia
            product={product}
            aspect="aspect-square lg:aspect-[4/5]"
            sizes="(min-width: 1024px) 50vw, 100vw"
            priority
          />
        )}
      </div>
      {thumbs.length > 0 && (
        <div className="grid grid-cols-4 gap-2 lg:order-1 lg:flex lg:flex-col lg:gap-2.5">
          {thumbs.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => pickThumb(i)}
              aria-label={`Ver foto ${i + 1}`}
              aria-current={i === active ? "true" : undefined}
              className={`m-thumb block rounded-[22px] border-0 bg-transparent p-0 ${i === active ? "m-thumb-on" : ""}`}
            >
              <ProductMedia product={product} image={i} aspect="aspect-square" sizes="96px" />
            </button>
          ))}
        </div>
      )}

      {hasPhotos && (
        <dialog ref={dialog} aria-label="Fotos del producto" className="m-lightbox">
          <div ref={strip} onScroll={onScroll} className="m-lightbox-strip">
            {product.images.map((img, i) => (
              <div key={i} className="m-lightbox-slide">
                <Image
                  src={img.url}
                  alt={product.name}
                  data-product-img=""
                  fill
                  sizes="100vw"
                  className="object-contain"
                />
              </div>
            ))}
          </div>
          <form method="dialog" className="m-lightbox-close">
            <button type="submit" aria-label="Cerrar" className="m-icon-btn" autoFocus>
              <CloseIcon size={20} />
            </button>
          </form>
          {product.images.length > 1 && (
            <>
              <span className="m-lightbox-count" aria-live="polite">
                {shown + 1} / {product.images.length}
              </span>
              <button
                type="button"
                onClick={() => go(-1)}
                disabled={shown === 0}
                aria-label="Foto anterior"
                className="m-lightbox-nav m-lightbox-prev max-lg:!hidden"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                disabled={shown === product.images.length - 1}
                aria-label="Foto siguiente"
                className="m-lightbox-nav m-lightbox-next max-lg:!hidden"
              >
                ›
              </button>
            </>
          )}
        </dialog>
      )}
    </div>
  );
}
