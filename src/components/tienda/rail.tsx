"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ChevronIcon } from "@/components/ui/icons";

/**
 * Carrusel de tarjetas: scroll nativo con snap (se desliza con el dedo en el celular). En desktop
 * suma flechas, que solo aparecen si hay más tarjetas de las que entran (Brai, 09/12).
 */
export function Rail({ note, children }: { note: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft <= 1,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [update]);

  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };

  const scrollable = !(edges.start && edges.end);

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="m-p">{note}</div>
        {scrollable ? (
          <div className="hidden gap-2 lg:flex">
            <button
              type="button"
              className="m-pill m-pill-ghost !w-11 !px-0 disabled:opacity-30"
              onClick={() => move(-1)}
              disabled={edges.start}
              aria-label="Ver anteriores"
            >
              <ChevronIcon dir="left" />
            </button>
            <button
              type="button"
              className="m-pill m-pill-ghost !w-11 !px-0 disabled:opacity-30"
              onClick={() => move(1)}
              disabled={edges.end}
              aria-label="Ver más"
            >
              <ChevronIcon />
            </button>
          </div>
        ) : null}
      </div>
      <div
        ref={ref}
        onScroll={update}
        className="rail -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 lg:mx-0 lg:gap-4 lg:px-0"
      >
        {children}
      </div>
    </>
  );
}
