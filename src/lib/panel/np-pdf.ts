import "server-only";
import { getDocumentProxy } from "unpdf";
import type { NpItem } from "./np-parse";

/**
 * Texto del PDF con su posición, página por página (docs/12: sin depender de `pdftotext`).
 * El PDF trae datos personales del titular: se lee en memoria y no se guarda ni se loguea.
 */
export async function pdfItems(bytes: Uint8Array): Promise<NpItem[][]> {
  const pdf = await getDocumentProxy(bytes);
  const pages: NpItem[][] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    pages.push(
      items.flatMap((it) =>
        "str" in it && it.str.trim()
          ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number }]
          : [],
      ),
    );
  }
  return pages;
}
