/**
 * Talle de una prenda a partir del nombre que manda SM: la API no trae el talle como dato y cada
 * talle es un producto aparte ("… TALLE UNICO NEGRO", "… XXLARGE ROJO", "… TALLE 90"). Devuelve
 * null si el nombre no lo dice: nunca se inventa un talle.
 */
const WORDS: [RegExp, string][] = [
  [/\btalle\s+[uú]nico\b/i, "único"],
  [/\bxxlarge\b/i, "XXL"],
  [/\bxlarge\b/i, "XL"],
  [/\blarge\b/i, "L"],
  [/\bmedium\b/i, "M"],
  [/\bsmall\b/i, "S"],
  [/\btalle\s+(\d{1,3}|xs|s|m|l|xl|xxl|xxxl)\b/i, "$1"],
  [/(?:^|\s)(xxxl|xxl|xl|xs|s\/m|m\/l|l\/xl|s|m|l)(?=\s|$)/i, "$1"],
];

export function sizeFromName(name: string): string | null {
  for (const [re, out] of WORDS) {
    const m = name.match(re);
    if (m) return out.startsWith("$") ? m[1]!.toUpperCase() : out;
  }
  return null;
}
