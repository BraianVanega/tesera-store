/**
 * Categorías de la tienda: las del diseño aprobado más el reparto de Brai (09/12), que agrupa las
 * ~60 subcategorías de SM en 10. "kits" dejó de existir (sus productos pasaron a otras).
 * El slug va en la URL literal para SEO: /sex-shop/[categoria] (docs/01, docs/09).
 * `silhouette`: forma CSS que se muestra mientras el producto no tiene fotos reales (docs/02).
 */
export const CATEGORIES = [
  { slug: "succionadores", name: "Succionadores", silhouette: "sh-glow" },
  { slug: "vibradores", name: "Vibradores", silhouette: "sh-night" },
  { slug: "dildos", name: "Dildos", silhouette: "sh-skin" },
  { slug: "anal", name: "Anal", silhouette: "sh-night" },
  { slug: "para-el", name: "Para él", silhouette: "sh-x" },
  { slug: "parejas", name: "Parejas", silhouette: "sh-glow" },
  { slug: "fetiche-bdsm", name: "Fetiche y BDSM", silhouette: "sh-kit" },
  { slug: "lubricantes", name: "Lubricantes", silhouette: "sh-bottle" },
  { slug: "cuidado-y-bienestar", name: "Cuidado y bienestar", silhouette: "sh-jar" },
  { slug: "lenceria", name: "Lencería", silhouette: "sh-lace" },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]["slug"];

/**
 * Foto de portada de cada categoría en la home (slug del producto). Si falta, o el producto no
 * está publicado, se usa el primer destacado con stock de la categoría, o el primero con stock.
 */
/**
 * Orden de los combos en la home (comienzo del slug). Brai, 11/12: "para él" al final por ser el
 * más explícito, y "punto G" en su lugar. Los que no están en la lista (o un combo nuevo) van
 * después, si sobra lugar.
 */
export const HOME_COMBOS_ORDER = [
  "combo-frio-y-calor",
  "combo-atados",
  "combo-punto-g",
  "combo-anal-primeros-pasos",
  "combo-noche-de-masajes",
  "combo-juego-de-a-dos",
  "combo-a-distancia",
  "combo-para-el",
];

export const CATEGORY_COVERS: Partial<Record<CategorySlug, string>> = {
  anal: "anal-plug-heart-love-metal-small-red",
  "fetiche-bdsm": "antifaz-cupido-dorado",
  lenceria: "body-de-encaje-cruzado-talle-unico-negro",
};

/** Categoría de los borradores importados de SM (la API no trae categoría). Nunca se publica. */
export const UNCATEGORIZED = "sin-categoria";

export function isCategory(slug: string): slug is CategorySlug {
  return CATEGORIES.some((c) => c.slug === slug);
}

export function categoryBySlug(slug: string) {
  return CATEGORIES.find((c) => c.slug === slug);
}

/** Silueta por categoría; las desconocidas usan la genérica del diseño. */
export function silhouetteFor(category: string): string {
  return categoryBySlug(category)?.silhouette ?? "sh-x";
}
