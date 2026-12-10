import type { CategorySlug } from "../catalog/categories";

/**
 * Guía de cuidado y uso por categoría (Brai, 09/12): cada ficha lleva un link a la nota que le
 * corresponde. `tests/unit/blog-content.test.ts` verifica que cada nota exista.
 */
const TOYS = { slug: "como-limpiar-y-cuidar-tus-juguetes", label: "Cómo cuidarlo" };

export const CARE_GUIDES: Record<CategorySlug, { slug: string; label: string }> = {
  succionadores: TOYS,
  vibradores: TOYS,
  dildos: TOYS,
  anal: TOYS,
  "para-el": TOYS,
  parejas: TOYS,
  "cuidado-y-bienestar": TOYS,
  "fetiche-bdsm": {
    slug: "como-cuidar-esposas-latigos-y-accesorios",
    label: "Cómo cuidarlo y usarlo",
  },
  lenceria: { slug: "como-lavar-y-guardar-la-lenceria", label: "Cómo lavarla" },
  lubricantes: {
    slug: "lubricante-base-agua-silicona-o-hibrido",
    label: "Cuál elegir y cómo usarlo",
  },
};

/** La guía de la categoría del producto, o null si la categoría no tiene. */
export function careGuideFor(category: string): { slug: string; label: string } | null {
  return Object.hasOwn(CARE_GUIDES, category) ? CARE_GUIDES[category as CategorySlug] : null;
}
