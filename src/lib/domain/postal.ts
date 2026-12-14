/**
 * Provincia a partir del código postal completo (CPA): la letra inicial es la provincia
 * ("B7602XAB" → Buenos Aires). Chrome y otros autocompletan el CPA, así que si la persona no
 * eligió provincia, se deduce de ahí. Devuelve la provincia de la lista de SM, o null.
 */
const CPA: Record<string, string[]> = {
  A: ["salta"],
  B: ["buenos aires"],
  C: ["ciudad aut. de bs.as.", "ciudad autonoma de buenos aires", "capital federal", "caba"],
  D: ["san luis"],
  E: ["entre rios"],
  F: ["la rioja"],
  G: ["santiago del estero"],
  H: ["chaco"],
  J: ["san juan"],
  K: ["catamarca"],
  L: ["la pampa"],
  M: ["mendoza"],
  N: ["misiones"],
  P: ["formosa"],
  Q: ["neuquen"],
  R: ["rio negro"],
  S: ["santa fe"],
  T: ["tucuman"],
  U: ["chubut"],
  V: ["tierra del fuego"],
  W: ["corrientes"],
  X: ["cordoba"],
  Y: ["jujuy"],
  Z: ["santa cruz"],
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

export type Province = { id: number; name: string };

export function provinceFromCpa(cp: string, provinces: Province[]): Province | null {
  const m = /^\s*([a-z])\s*\d{4}/i.exec(cp);
  const names = m ? CPA[m[1]!.toUpperCase()] : undefined;
  if (!names) return null;
  return provinces.find((p) => names.includes(norm(p.name))) ?? null;
}

/** Nombre de la provincia por id (la lista de SM), o null si no está. */
export function provinceName(id: number | null | undefined, provinces: Province[]): string | null {
  if (!id) return null;
  return provinces.find((p) => p.id === id)?.name ?? null;
}
