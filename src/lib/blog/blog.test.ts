import { describe, expect, it } from "vitest";
import { PostError, formatPostDate, parsePost, publishedPosts } from "./parse";
import { type Post, blogCategoryBySlug, wordCount } from "./schema";

const answer = Array.from({ length: 45 }, (_, i) => `palabra${i}`).join(" ");

function mdx(over: Record<string, unknown> = {}, body = "## Hola\n\nCuerpo.") {
  const fm = {
    title: "Título de prueba largo",
    description:
      "Una descripción de prueba que tiene más de cincuenta caracteres para pasar la validación.",
    category: "lubricantes",
    author: "equipo",
    publishedAt: "2026-12-01",
    updatedAt: "2026-12-08",
    answer,
    faq: [
      { q: "¿Pregunta uno?", a: "Respuesta uno con suficiente texto." },
      { q: "¿Pregunta dos?", a: "Respuesta dos con suficiente texto." },
      { q: "¿Pregunta tres?", a: "Respuesta tres con suficiente texto." },
    ],
    related: ["gel", "vib"],
    ...over,
  };
  return `---\n${JSON.stringify(fm)}\n---\n${body}`;
}

describe("parsePost", () => {
  it("valida el frontmatter y separa el cuerpo", () => {
    const p = parsePost("mi-guia", mdx());
    expect(p).toMatchObject({ slug: "mi-guia", category: "lubricantes", draft: false });
    expect(p.body).toBe("## Hola\n\nCuerpo.");
  });

  it("rechaza slugs inválidos y archivos sin frontmatter", () => {
    expect(() => parsePost("Mi Guía", mdx())).toThrow(PostError);
    expect(() => parsePost("guia", "sin frontmatter")).toThrow(/frontmatter/);
  });

  it("informa cada campo inválido", () => {
    expect(() => parsePost("guia", mdx({ answer: "muy corta", faq: [] }))).toThrow(
      /answer: La respuesta va de 40 a 60 palabras; faq/,
    );
    expect(() => parsePost("guia", mdx({ publishedAt: "2026-13-45" }))).toThrow(/publishedAt/);
    expect(() => parsePost("guia", mdx({ publishedAt: "8/12/2026" }))).toThrow(/AAAA-MM-DD/);
    expect(() => parsePost("guia", mdx({ updatedAt: "2026-11-01" }))).toThrow(
      /updatedAt: updatedAt no puede ser anterior/,
    );
    expect(() => parsePost("guia", mdx({ category: "otra" }))).toThrow(/category/);
  });
});

describe("helpers", () => {
  it("cuenta palabras y busca temas", () => {
    expect(wordCount("  una  dos\ntres ")).toBe(3);
    expect(wordCount("")).toBe(0);
    expect(blogCategoryBySlug("lubricantes")?.name).toBe("Lubricantes");
    expect(blogCategoryBySlug("nope")).toBeUndefined();
  });

  it("ordena los publicados y omite borradores", () => {
    const base = parsePost("a", mdx());
    const posts: Post[] = [
      { ...base, slug: "b", updatedAt: "2026-12-08" },
      { ...base, slug: "a", updatedAt: "2026-12-08" },
      { ...base, slug: "viejo", updatedAt: "2026-12-02" },
      { ...base, slug: "borrador", draft: true },
    ];
    expect(publishedPosts(posts).map((p) => p.slug)).toEqual(["a", "b", "viejo"]);
  });

  it("formatea fechas sin correrse de día", () => {
    expect(formatPostDate("2026-12-08")).toBe("8 de diciembre de 2026");
  });
});
