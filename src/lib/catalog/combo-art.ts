/**
 * Imagen de cada combo (Brai, 11/12): las fotos de lo que trae, sobre un tono de la paleta, con
 * íconos que reflejan el nombre. Acá está todo lo puro (diseño, íconos, versión); la ruta
 * `/img/combo/[id]/[v]` trae las fotos y compone con sharp. Sin texto: el nombre va en la tarjeta.
 */

export const ART = { width: 1080, height: 1350 } as const;

/** Sube este número si cambia el diseño: cambia la URL y el CDN pide la imagen nueva. */
const ART_VERSION = 2;

export type Rect = { x: number; y: number; w: number; h: number };

const M = 80; // margen
const GAP = 40;

/**
 * Casilleros de las fotos: el primero (el producto principal) grande arriba y el resto en una fila
 * abajo. Con uno solo, ocupa todo.
 */
export function comboTiles(count: number): Rect[] {
  const inner = ART.width - 2 * M;
  if (count <= 1) return [{ x: M, y: M, w: inner, h: ART.height - 2 * M }];
  const mainH = 760;
  const rowY = M + mainH + GAP;
  const rowH = ART.height - M - rowY;
  const rest = Math.min(count - 1, 3);
  const w = Math.floor((inner - GAP * (rest - 1)) / rest);
  return [
    { x: M, y: M, w: inner, h: mainH },
    ...Array.from({ length: rest }, (_, i) => ({ x: M + i * (w + GAP), y: rowY, w, h: rowH })),
  ];
}

/** Categorías de consumibles: van en la fila de abajo, nunca como foto principal. */
const CONSUMABLES = new Set(["lubricantes", "cuidado-y-bienestar"]);

/** Orden de las fotos: primero los juguetes y accesorios, después consumibles; dentro, el más caro. */
export function partsOrder<T extends { category: string; price: number }>(parts: T[]): T[] {
  const rank = (p: T) => (CONSUMABLES.has(p.category) ? 1 : 0);
  return [...parts].sort((a, b) => rank(a) - rank(b) || b.price - a.price);
}

/** Íconos de línea (viewBox 24×24), dibujados para Tésera. */
export const ICONS = {
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  waves: '<path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  sparkle:
    '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  target:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  signal: '<path d="M2 9.5a14 14 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8 15.5a6 6 0 0 1 8 0M12 19h.01"/>',
  snowflake: '<path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9 3.5l3 2 3-2M9 20.5l3-2 3 2"/>',
  flame:
    '<path d="M12 22c4 0 7-2.8 7-7 0-4-3-6-4-10-1 2-2 3-4 3 0-2-1-4-2-6-1 4-4 7-4 13 0 4.2 3 7 7 7z"/>',
  gift: '<path d="M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C10 3 6 3 6 6s3 1 6 1zM12 7c2-4 6-4 6-1s-3 1-6 1z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01"/>',
  sprout: '<path d="M12 21v-9M12 12c0-4 3-7 8-7 0 5-3 7-8 7zM12 14c0-3-2-5-6-5 0 4 2 5 6 5z"/>',
  mars: '<circle cx="10" cy="14" r="6"/><path d="M14.5 9.5L20 4M15 4h5v5"/>',
  cuffs: '<circle cx="7" cy="15" r="4"/><circle cx="17" cy="15" r="4"/><path d="M9.5 11.5l1.5-3h2l1.5 3"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  steps: '<path d="M3 20h5v-5h5v-5h5V5h3"/>',
} as const;

export type IconKey = keyof typeof ICONS;

/** Íconos según palabras del nombre/slug del combo (máximo 2). Sin coincidencia: regalo. */
const ICON_RULES: [RegExp, IconKey[]][] = [
  [/fr[ií]o.*calor/, ["snowflake", "flame"]],
  [/succi[oó]n.*cuidado/, ["waves", "heart"]],
  [/primeros?.pasos/, ["sprout"]],
  [/de.a.poco/, ["steps"]],
  [/primer.vibrador/, ["sparkle"]],
  [/punto.g/, ["target"]],
  [/distancia/, ["signal"]],
  [/regalo/, ["gift"]],
  [/juego|dados/, ["dice"]],
  [/para.el\b|para.él/, ["mars"]],
  [/atad|esposas/, ["cuffs"]],
  [/noche|masaje/, ["moon"]],
];

export function comboIcons(nameOrSlug: string): IconKey[] {
  const s = nameOrSlug.toLowerCase();
  return ICON_RULES.find(([re]) => re.test(s))?.[1] ?? ["gift"];
}

/** Tonos de la paleta (los mismos de las portadas de categoría). */
const TINTS: [string, string][] = [
  ["#f8d9c4", "#e3a98a"],
  ["#f6cfc9", "#d98c8a"],
  ["#f6dfb8", "#d9a27e"],
  ["#f1c3ad", "#c27a5c"],
  ["#f4d0d8", "#c98a9a"],
];

/** Hash corto y estable (FNV-1a, base 36). */
export function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const svg = (inner: string, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ART.width}" height="${ART.height}" viewBox="0 0 ${ART.width} ${ART.height}">${defs}${inner}</svg>`;

/**
 * Capas en SVG. `background`: degradé y casilleros blancos (las fotos se pegan encima, dentro de
 * cada uno). `overlay`, por encima de las fotos: el "+" entre ellas y los íconos arriba a la derecha.
 */
export function comboSvgLayers(
  seed: string,
  tiles: Rect[],
  icons: IconKey[],
): { background: string; overlay: string } {
  const [light, deep] = TINTS[parseInt(shortHash(seed), 36) % TINTS.length];
  const cards = tiles
    .map((t) => `<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" rx="44" fill="#fff"/>`)
    .join("");
  const plus =
    tiles.length > 1
      ? `<g transform="translate(${ART.width / 2} ${tiles[1].y - GAP / 2})"><circle r="40" fill="#5c1a2c"/><path d="M-16 0h32M0-16v32" stroke="#f7efe6" stroke-width="7" stroke-linecap="round"/></g>`
      : "";
  const badges = icons
    .map((k, i) => {
      const cx = ART.width - M - 90 - (icons.length - 1 - i) * 180; // se leen de izquierda a derecha
      return `<g transform="translate(${cx} ${M + 90})"><circle r="78" fill="#1d1311"/><g transform="translate(-48 -48) scale(4)" fill="none" stroke="#f7efe6" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</g></g>`;
    })
    .join("");
  return {
    background: svg(
      `<rect width="100%" height="100%" fill="url(#g)"/>${cards}`,
      `<defs><radialGradient id="g" cx="30%" cy="20%" r="95%"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${deep}"/></radialGradient></defs>`,
    ),
    overlay: svg(plus + badges),
  };
}

/** Espacio libre dentro del casillero para la foto (deja aire alrededor). */
export function photoBox(t: Rect): Rect {
  const pad = Math.round(Math.min(t.w, t.h) * 0.07);
  return { x: t.x + pad, y: t.y + pad, w: t.w - 2 * pad, h: t.h - 2 * pad };
}

/**
 * URL de la imagen del combo. La versión cambia si cambian las fotos de sus partes (o el diseño),
 * así la caché larga nunca muestra una imagen vieja.
 */
export function comboArtSrc(comboId: string, partImageIds: string[]): string {
  const v = shortHash([ART_VERSION, ...partImageIds].join(","));
  return `/img/combo/${comboId}/${v}`;
}
