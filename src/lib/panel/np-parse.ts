/**
 * Lectura de la Nota de Pedido (NP) de SM (docs/12). Puro: recibe el texto del PDF con sus
 * posiciones (`np-pdf.ts` lo extrae) y devuelve la compra. Nunca lee la sección de datos del
 * cliente: solo el encabezado (NP, fecha), el detalle y los totales.
 *
 * Cómo se arma cada línea: una fila del detalle es la que tiene, a la derecha de la columna
 * "Cantidad", `cantidad $unitario $I.I. bonif% $total` (a veces en un solo texto, a veces
 * partido). El código y la descripción pueden ocupar dos renglones: cada pedazo va a la fila
 * más cercana en altura.
 */

export type NpItem = { str: string; x: number; y: number };

export type NpLine = {
  code: string;
  description: string;
  qty: number;
  listPrice: number;
  internalTax: number;
  discountPct: number;
  lineTotal: number;
};

export type NpDoc = {
  supplierRef: string;
  issuedAt: string | null; // YYYY-MM-DD
  paymentTerms: string | null;
  net: number;
  total: number;
  lines: NpLine[];
};

export type NpParse = { ok: true; doc: NpDoc; warnings: string[] } | { ok: false; error: string };

const squash = (s: string) => s.replace(/\s+/g, "");

/** "$18.087,00", "$269. 088, 72" o "53,00" → número. */
export function parseArMoney(s: string): number | null {
  const v = squash(s).replace(/^\$/, "").replace(/%$/, "");
  if (!/^\d{1,3}(\.?\d{3})*(,\d{1,2})?$/.test(v)) return null;
  return Number(v.replace(/\./g, "").replace(",", "."));
}

const MONEY = String.raw`\$\s*([\d.\s]+,\s*\d{2})`;
const ROW = new RegExp(String.raw`^(\d+)\s+${MONEY}\s+${MONEY}\s+([\d.,]+)\s*%\s+${MONEY}$`);

/** Valor a la derecha de una etiqueta, en el mismo renglón (`NP:`, `Neto:`, …). */
function valueRightOf(items: NpItem[], label: string): string | null {
  const l = items.find((i) => squash(i.str) === label);
  if (!l) return null;
  const v = items
    .filter((i) => i !== l && Math.abs(i.y - l.y) <= 1.5 && i.x > l.x)
    .sort((a, b) => a.x - b.x)[0];
  return v ? v.str : null;
}

const nearest = <T extends { y: number }>(rows: T[], y: number) =>
  rows.reduce((best, r) => (Math.abs(r.y - y) < Math.abs(best.y - y) ? r : best));

export function parseNp(pages: NpItem[][]): NpParse {
  const all = pages.flat();
  const ref = squash(valueRightOf(all, "NP:") ?? "");
  if (!/^\d{6,}$/.test(ref)) return { ok: false, error: "No parece una Nota de Pedido de SM." };

  const header = all.find((i) => squash(i.str) === "Código");
  const descHead = all.find((i) => squash(i.str) === "Descripción");
  const qtyHead = all.find((i) => squash(i.str).startsWith("Cantidad"));
  if (!header || !descHead || !qtyHead) {
    return { ok: false, error: "No encontré la tabla del detalle en el PDF." };
  }
  const qtyX = qtyHead.x - 5;
  const descX = descHead.x - 5;

  const lines: (NpLine & { y: number; page: number; code: string })[] = [];
  const pieces: { page: number; y: number; x: number; str: string }[] = [];
  let ended = false;
  pages.forEach((items, page) => {
    if (ended) return;
    const headerHere = items.includes(header);
    const neto = items.find((i) => squash(i.str) === "Neto:");
    const below = (i: NpItem) => (!headerHere || i.y < header.y - 2) && (!neto || i.y > neto.y + 1);
    const detail = items.filter(below);
    if (neto) ended = true;

    // Filas: lo que está a la derecha de "Cantidad", agrupado por altura.
    const right = detail.filter((i) => i.x >= qtyX).sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: { y: number; parts: NpItem[] }[] = [];
    for (const it of right) {
      const row = rows.find((r) => Math.abs(r.y - it.y) <= 1.5);
      if (row) row.parts.push(it);
      else rows.push({ y: it.y, parts: [it] });
    }
    for (const r of rows) {
      const text = r.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.str)
        .join(" ")
        .trim();
      const m = ROW.exec(text);
      if (!m) continue;
      lines.push({
        page,
        y: r.y,
        code: "",
        description: "",
        qty: Number(m[1]),
        listPrice: parseArMoney(m[2])!,
        internalTax: parseArMoney(m[3])!,
        discountPct: parseArMoney(m[4])!,
        lineTotal: parseArMoney(m[5])!,
      });
    }
    for (const i of detail) if (i.x < qtyX) pieces.push({ page, y: i.y, x: i.x, str: i.str });
  });
  if (!lines.length)
    return { ok: false, error: "La Nota de Pedido no tiene líneas que pueda leer." };

  // Código y descripción: cada pedazo va a la fila más cercana de su página.
  const codeParts = new Map<object, string[]>();
  const descParts = new Map<object, string[]>();
  for (const p of pieces.sort((a, b) => b.y - a.y)) {
    const candidates = lines.filter((l) => l.page === p.page);
    if (!candidates.length) continue;
    const line = nearest(candidates, p.y);
    const map = p.x < descX ? codeParts : descParts;
    map.set(line, [...(map.get(line) ?? []), p.str]);
  }
  for (const l of lines) {
    l.code = squash((codeParts.get(l) ?? []).join("")).toUpperCase();
    l.description = (descParts.get(l) ?? []).join(" ").replace(/\s+/g, " ").trim();
  }

  const net = parseArMoney(valueRightOf(all, "Neto:") ?? "");
  const total = parseArMoney(valueRightOf(all, "Total:") ?? "") ?? net;
  if (net == null) return { ok: false, error: "No encontré el Neto de la Nota de Pedido." };

  const date = squash(valueRightOf(all, "Ingreso:") ?? "").match(/^(\d{2})-(\d{2})-(\d{4})$/);
  const terms = all.find((i) => /^Forma de pago:/i.test(i.str.trim()));

  const doc: NpDoc = {
    supplierRef: ref,
    issuedAt: date ? `${date[3]}-${date[2]}-${date[1]}` : null,
    paymentTerms: terms ? terms.str.replace(/^\s*Forma de pago:\s*/i, "").trim() || null : null,
    net,
    total: total!,
    lines: lines.map(
      ({ code, description, qty, listPrice, internalTax, discountPct, lineTotal }) => ({
        code,
        description,
        qty,
        listPrice,
        internalTax,
        discountPct,
        lineTotal,
      }),
    ),
  };
  return { ok: true, doc, warnings: checkNp(doc) };
}

/** Controles de docs/12: fórmula de cada línea, suma contra el Neto, códigos presentes. */
export function checkNp(doc: NpDoc): string[] {
  const w: string[] = [];
  for (const l of doc.lines) {
    if (!l.code) w.push(`Una línea no tiene código (${l.description || "sin descripción"}).`);
    const expected = l.qty * l.listPrice * (1 - l.discountPct / 100) + l.internalTax;
    if (Math.abs(expected - l.lineTotal) > 0.05) {
      w.push(`${l.code || l.description}: el total de la línea no cierra con la cuenta.`);
    }
  }
  const sum = doc.lines.reduce((a, l) => a + l.lineTotal, 0);
  if (Math.abs(sum - doc.net) > 0.05) {
    w.push(`La suma de las líneas no da el Neto de la Nota de Pedido.`);
  }
  return w;
}

/** Costo neto por unidad de una línea (lo que se pagó de verdad, con la bonificación). */
export function npUnitCost(l: Pick<NpLine, "lineTotal" | "qty">): number {
  return Math.round((l.lineTotal / l.qty) * 100) / 100;
}
