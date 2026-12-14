/**
 * Anchos que genera el optimizador de fotos de Next (next.config.ts). Pocos a propósito: cada
 * versión guardada le sirve a más clientes y se gastan menos transformaciones del cupo de Vercel.
 * El navegador elige el ancho siguiente al que necesita, así que nunca se ve más borrosa.
 *
 * - 640: tarjeta en celular (50vw) y en escritorio sin retina.
 * - 828: tarjeta de la home en celular (276 px × 3) y en escritorio retina (25vw).
 * - 1200: tarjeta de categoría en escritorio retina y foto grande de la ficha en celular.
 * - 1920: foto grande de la ficha en escritorio retina.
 * - 128/256/384: miniaturas (84–112 px) en 1×, 2× y 3×.
 */
export const IMAGE_DEVICE_SIZES = [640, 828, 1200, 1920];
export const IMAGE_SIZES = [128, 256, 384];
export const IMAGE_QUALITY = 75;
