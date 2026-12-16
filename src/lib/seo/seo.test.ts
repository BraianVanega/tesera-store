import { describe, expect, it } from "vitest";
import { config } from "../config";
import { formatMoney } from "../shop/format";
import { parsePost } from "../blog/parse";
import type { Post } from "../blog/schema";
import {
  authorLd,
  blogPostingLd,
  breadcrumbLd,
  faqLd,
  itemListLd,
  organizationLd,
  productLd,
  serializeLd,
  webPageLd,
  websiteLd,
} from "./jsonld";
import {
  allFaq,
  freeShippingList,
  SHIPPING_ANSWER,
  metaDescription,
  shippingFaq,
  shippingTable,
} from "./help";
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
      logo: { url: `${SITE}/logo.png`, width: 512, height: 512 },
      sameAs: ["https://www.instagram.com/tesera.sexshop/"],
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
    const full = productLd(
      SITE,
      {
        ...p,
        description: "Neutro",
        images: ["https://x/y.jpg", "https://x/z.jpg"],
        brand: "Satisfyer",
        category: "Succionadores",
      },
      true,
    );
    expect(full).toMatchObject({
      description: "Neutro",
      image: ["https://x/y.jpg", "https://x/z.jpg"],
      brand: { "@type": "Brand", name: "Satisfyer" },
      category: "Succionadores",
      offers: {
        availability: "https://schema.org/InStock",
        itemCondition: "https://schema.org/NewCondition",
      },
    });
    const bare = productLd(SITE, { ...p, images: [] }, true);
    for (const k of ["description", "image", "brand", "category"])
      expect(bare).not.toHaveProperty(k);
  });

  it("catálogo: página de colección con los productos en orden (máx. 30)", () => {
    const items = Array.from({ length: 35 }, (_, i) => ({ slug: `p${i}`, name: `P${i}` }));
    const ld = itemListLd(SITE, "/sex-shop/lubricantes", "Lubricantes", items) as {
      mainEntity: { numberOfItems: number; itemListElement: { position: number; url: string }[] };
    };
    expect(ld).toMatchObject({ "@type": "CollectionPage", url: `${SITE}/sex-shop/lubricantes` });
    expect(ld.mainEntity.numberOfItems).toBe(35);
    expect(ld.mainEntity.itemListElement).toHaveLength(30);
    expect(ld.mainEntity.itemListElement[0]).toMatchObject({
      position: 1,
      url: `${SITE}/producto/p0`,
    });
  });

  it("página informativa con fecha de revisión", () => {
    expect(
      webPageLd(SITE, { path: "/x", name: "X", description: "d", dateModified: "2026-12-09" }),
    ).toMatchObject({ "@type": "WebPage", url: `${SITE}/x`, dateModified: "2026-12-09" });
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
        `${SITE}/envios-discretos`,
        `${SITE}/preguntas-frecuentes`,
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
    const txt = llmsTxt(SITE, [post], { CABA: 30_000, GBA: 40_000, INTERIOR: 60_000 });
    expect(txt.startsWith("# Tésera\n")).toBe(true);
    expect(txt).toContain(`- [Lubricantes](${SITE}/sex-shop/lubricantes)`);
    expect(txt).toContain(`- [${post.title}](${SITE}/blog/guia-lubricantes): ${post.description}`);
    expect(txt).toContain(`${SITE}/blog/categoria/envios-y-discrecion`);
    expect(txt).toMatch(
      /Envío gratis desde \$\s?30\.000 en CABA, desde \$\s?40\.000 en GBA y desde \$\s?60\.000 en el resto del país\./,
    );
    const none = llmsTxt(SITE, [post], { CABA: null, GBA: null, INTERIOR: null });
    expect(none).not.toContain("Envío gratis");
    expect(llmsTxt(SITE, [post])).toContain("Envío gratis desde");
    expect(txt).toContain(`- [Envíos discretos](${SITE}/envios-discretos): ${SHIPPING_ANSWER}`);
    expect(txt).toContain(`${SITE}/preguntas-frecuentes`);
  });
});

describe("páginas de ayuda", () => {
  it("la respuesta corta tiene entre 40 y 60 palabras (GEO, docs/09)", () => {
    const words = SHIPPING_ANSWER.split(/\s+/).length;
    expect(words).toBeGreaterThanOrEqual(40);
    expect(words).toBeLessThanOrEqual(60);
    expect(SHIPPING_ANSWER).toContain("llega en 24 h");
    expect(SHIPPING_ANSWER).toContain("TESERA");
  });
  it("plazos y envío gratis por zona salen de los montos vigentes", () => {
    const [caba, gba, interior] = shippingTable({ CABA: 30_000, GBA: 40_000, INTERIOR: null });
    expect(caba).toMatchObject({ zone: "CABA", delivery: "Llega en 24 h" });
    expect(caba!.freeFrom).toMatch(/30\.000/);
    expect(gba!.freeFrom).toMatch(/40\.000/);
    expect(interior!.freeFrom).toBe("Se cotiza con tu CP");
    expect(shippingTable()[2]!.freeFrom).toMatch(/40\.000/); // respaldo de config
  });
  it("lista de montos y pregunta del costo del envío", () => {
    expect(freeShippingList({ CABA: null, GBA: null, INTERIOR: null })).toBe("");
    expect(freeShippingList({ CABA: 40_000, GBA: 40_000, INTERIOR: 40_000 })).toMatch(
      /^desde \$\s?40\.000 en todo el país$/,
    );
    expect(freeShippingList({ CABA: null, GBA: 40_000, INTERIOR: null })).toMatch(
      /^desde \$\s?40\.000 en GBA$/,
    );
    const cost = (f: Parameters<typeof shippingFaq>[0]) =>
      shippingFaq(f).find((q) => q.q === "¿Cuánto cuesta el envío?")!.a;
    expect(cost({ CABA: null, GBA: null, INTERIOR: null })).toBe(
      "El costo se calcula con tu código postal y lo ves antes de pagar.",
    );
    expect(cost({ CABA: 45_000, GBA: 50_000, INTERIOR: 60_000 })).toMatch(
      /^Es gratis desde \$\s?45\.000 en CABA, desde \$\s?50\.000 en GBA y desde \$\s?60\.000 en el resto del país, sobre el precio de lista\./,
    );
  });
  it("las preguntas usan los valores de config y no hablan de devoluciones", () => {
    const min = (n?: number) => shippingFaq(undefined, n).find((q) => /compra mínima/.test(q.q));
    expect(min()!.a).toContain(formatMoney(config.minOrderSubtotal));
    expect(min(0)).toBeUndefined();
    const text = allFaq()
      .flatMap((g) => g.items.map((f) => `${f.q} ${f.a}`))
      .join(" ");
    expect(text).toContain("10% OFF");
    expect(text).toContain("24 horas");
    expect(text).not.toMatch(/devoluci|reembols/i);
    for (const g of allFaq()) expect(g.items.length).toBeGreaterThan(0);
  });
  it("meta description ≤ 155, cortada en una palabra", () => {
    expect(metaDescription("  corta   y   limpia ")).toBe("corta y limpia");
    const long = `${"palabra ".repeat(40)}fin`;
    const d = metaDescription(long);
    expect(d.length).toBeLessThanOrEqual(155);
    expect(d.endsWith("palabra…")).toBe(true);
    // Sin espacios razonables: corta igual, sin pasarse.
    expect(metaDescription("x".repeat(200))).toHaveLength(155);
    expect(metaDescription("hola, ".repeat(40))).toMatch(/hola…$/);
  });
});
