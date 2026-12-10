/**
 * Contenido real del blog (content/blog): todo artículo tiene que pasar la validación
 * (respuesta inicial, fechas, FAQ, relacionados) y tener al menos un H2 en el cuerpo.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CARE_GUIDES } from "../../src/lib/blog/care";
import { parsePost } from "../../src/lib/blog/parse";

const DIR = path.join(__dirname, "..", "..", "content", "blog");
const files = readdirSync(DIR).filter((f) => f.endsWith(".mdx"));

describe("artículos del blog", () => {
  it("hay al menos uno", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s es válido", (f) => {
    const post = parsePost(f.slice(0, -4), readFileSync(path.join(DIR, f), "utf8"));
    expect(post.body).toMatch(/^## /m);
    // Linkeo interno (docs/09): al menos un link a la tienda.
    expect(post.body).toMatch(/\]\(\/(sex-shop|producto)\//);
  });

  it("las guías de cuidado de cada categoría existen", () => {
    for (const g of Object.values(CARE_GUIDES)) expect(files).toContain(`${g.slug}.mdx`);
  });
});
