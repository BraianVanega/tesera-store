import { describe, expect, it } from "vitest";
import { parsePost } from "../blog/parse";
import type { Post } from "../blog/schema";
import {
  authorLd,
  blogPostingLd,
  breadcrumbLd,
  faqLd,
  organizationLd,
  productLd,
  serializeLd,
  websiteLd,
} from "./jsonld";
import { llmsTxt } from "./llms";
import { PRIVATE_PATHS, TRAINING_BOTS, robotsRules } from "./robots";
import { sitemapEntries } from "./sitemap";

const SITE = "https://tesera.com.ar";
const answer = Array.from({ length: 45 }, () => "palabra").join(" ");
const post: Post = parsePost(
  "guia-lubricantes",
  `---\n${JSON.stringify({
    title: "Guía de lubricantes para probar",
    description:
      "Una descripción de prueba que tiene más de cincuenta caracteres para pasar la validación.",
    category: "lubricantes",
    author: "equipo",
    publishedAt: "2026-12-01",
    updatedAt: "2026-12-08",
    answer,
    faq: [
      { q: "¿Uno?", a: "Respuesta uno con texto suficiente." },
      { q: "¿Dos?", a: "Respuesta dos con texto suficiente." },
      { q: "¿Tres?", a: "Respuesta tres con texto suficiente." },
    ],
    related: ["gel", "vib"],
  })}\n---\nCuerpo`,
);

describe("JSON-LD", () => {
  it("organización y sitio se enlazan por @id", () => {
    expect(organizationLd(SITE)).toMatchObject({
      "@type": "Organization",
      "@id": `${SITE}/#org`,
      url: `${SITE}/`,
    });
    expect(websiteLd(SITE)).toMatchObject({
      "@type": "WebSite",
      publisher: { "@id": `${SITE}/#org` },
    });
  });

  it("breadcrumb con posiciones y URLs absolutas", () => {
    expect(
      breadcrumbLd(SITE, [
        { name: "Inicio", path: "/" },
        { name: "Guías", path: "/blog" },
      ]).itemListElement,
    ).toEqual([
      { "@type": "ListItem", position: 1, name: "Inicio", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Guías", item: `${SITE}/blog` },
    ]);
  });

  it("artículo firmado por el equipo o por una persona", () => {
    const ld = blogPostingLd(SITE, post);
    expect(ld).toMatchObject({
      "@type": "BlogPosting",
      headline: post.title,
      datePublished: "2026-12-01",
      dateModified: "2026-12-08",
      articleSection: "Lubricantes",
      author: { "@id": `${SITE}/#org` },
    });
    expect(authorLd(SITE, { name: "Ana", role: "Asesora", type: "Person" })).toEqual({
      "@type": "Person",
      name: "Ana",
      jobTitle: "Asesora",
    });
  });

  it("FAQ con preguntas y respuestas", () => {
    expect(faqLd([{ q: "¿Uno?", a: "Sí." }])).toEqual({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        { "@type": "Question", name: "¿Uno?", acceptedAnswer: { "@type": "Answer", text: "Sí." } },
      ],
    });
  });

  it("producto: InStock solo si hay oferta disponible", () => {
    const p = { slug: "gel", name: "Gel", description: null, price: 11_900 };
    expect(productLd(SITE, p, false)).toMatchObject({
      offers: {
        price: 11_900,
        priceCurrency: "ARS",
        availability: "https://schema.org/OutOfStock",
      },
    });
    const full = productLd(SITE, { ...p, description: "Neutro", image: "https://x/y.jpg" }, true);
    expect(full).toMatchObject({
      description: "Neutro",
      image: "https://x/y.jpg",
      offers: { availability: "https://schema.org/InStock" },
    });
    expect(productLd(SITE, p, true)).not.toHaveProperty("description");
  });

  it("serializa escapando < para no cerrar el script", () => {
    expect(serializeLd({ a: "</script>" })).toBe('{"a":"\\u003c/script>"}');
  });
});

describe("robots", () => {
  it("en pre-lanzamiento bloquea todo y sin sitemap", () => {
    expect(robotsRules(SITE, true)).toEqual({
      rules: [{ userAgent: "*", disallow: "/" }],
      host: SITE,
    });
  });

  it("abierto: rutas sensibles fuera, bots de entrenamiento bloqueados, sitemap", () => {
    const r = robotsRules(SITE, false);
    expect(r.rules).toEqual([
      { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: TRAINING_BOTS, disallow: "/" },
    ]);
    expect(r.sitemap).toBe(`${SITE}/sitemap.xml`);
    expect(PRIVATE_PATHS).toEqual(expect.arrayContaining(["/checkout", "/pedido", "/panel"]));
    expect(TRAINING_BOTS).not.toContain("OAI-SearchBot");
  });
});

describe("sitemap", () => {
  it("incluye catálogo, productos y guías; nunca rutas sensibles", () => {
    const urls = sitemapEntries(SITE, [{ slug: "gel" }], [post]);
    const list = urls.map((u) => u.url);
    expect(list).toEqual(
      expect.arrayContaining([
        `${SITE}/`,
        `${SITE}/sex-shop/lubricantes`,
        `${SITE}/producto/gel`,
        `${SITE}/blog`,
        `${SITE}/blog/categoria/lubricantes`,
        `${SITE}/blog/guia-lubricantes`,
      ]),
    );
    expect(list.some((u) => /carrito|checkout|pedido|panel/.test(u))).toBe(false);
    expect(urls.find((u) => u.url === `${SITE}/blog`)?.lastModified).toBe("2026-12-08");
    expect(urls.find((u) => u.url === `${SITE}/blog/guia-lubricantes`)?.lastModified).toBe(
      "2026-12-08",
    );
  });

  it("sin guías, el listado va sin fecha", () => {
    const blog = sitemapEntries(SITE, [], []).find((u) => u.url === `${SITE}/blog`);
    expect(blog).not.toHaveProperty("lastModified");
  });
});

describe("llms.txt", () => {
  it("resume el sitio con catálogo, guías y temas", () => {
    const txt = llmsTxt(SITE, [post]);
    expect(txt.startsWith("# Tésera\n")).toBe(true);
    expect(txt).toContain(`- [Lubricantes](${SITE}/sex-shop/lubricantes)`);
    expect(txt).toContain(`- [${post.title}](${SITE}/blog/guia-lubricantes): ${post.description}`);
    expect(txt).toContain(`${SITE}/blog/categoria/envios-y-discrecion`);
    expect(txt).toMatch(/Envío gratis desde \$\s?30\.000 en CABA/);
  });
});
