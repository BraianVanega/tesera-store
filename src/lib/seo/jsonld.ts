import { AUTHORS, type Post, blogCategoryBySlug } from "../blog/schema";

/**
 * Datos estructurados (schema.org) generados desde datos reales, nunca inventados (docs/09).
 * Puros: reciben la URL base del sitio. Se insertan con <JsonLd />.
 */

export const ORG = {
  name: "Tésera",
  description:
    "Tienda online de bienestar íntimo en Argentina con envío discreto en caja neutra a todo el país.",
} as const;

type Json = Record<string, unknown>;

const abs = (site: string, p: string) => new URL(p, site).toString();

export function organizationLd(site: string): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": abs(site, "/#org"),
    name: ORG.name,
    url: abs(site, "/"),
    logo: abs(site, "/opengraph-image.png"),
    description: ORG.description,
    areaServed: "AR",
  };
}

export function websiteLd(site: string): Json {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": abs(site, "/#website"),
    name: ORG.name,
    url: abs(site, "/"),
    inLanguage: "es-AR",
    publisher: { "@id": abs(site, "/#org") },
  };
}

export function breadcrumbLd(site: string, items: { name: string; path: string }[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: abs(site, it.path),
    })),
  };
}

/** Firma: el equipo apunta a la organización; una persona va con nombre y rol. */
export function authorLd(
  site: string,
  a: { name: string; role: string; type: "Organization" | "Person" },
): Json {
  return a.type === "Organization"
    ? { "@id": abs(site, "/#org") }
    : { "@type": "Person", name: a.name, jobTitle: a.role };
}

export function blogPostingLd(site: string, post: Post): Json {
  const author = AUTHORS[post.author];
  const url = abs(site, `/blog/${post.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    headline: post.title,
    description: post.description,
    abstract: post.answer,
    url,
    mainEntityOfPage: url,
    inLanguage: "es-AR",
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    articleSection: blogCategoryBySlug(post.category)?.name,
    author: authorLd(site, author),
    publisher: { "@id": abs(site, "/#org") },
  };
}

export function faqLd(faq: { q: string; a: string }[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

/**
 * Producto con oferta en ARS al precio de lista. `available` sale de availability(): sin oferta
 * con stock nunca se marca InStock (docs/09).
 */
export function productLd(
  site: string,
  p: { slug: string; name: string; description: string | null; price: number; image?: string },
  available: boolean,
): Json {
  const url = abs(site, `/producto/${p.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    ...(p.description ? { description: p.description } : {}),
    ...(p.image ? { image: p.image } : {}),
    url,
    brand: { "@id": abs(site, "/#org") },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "ARS",
      price: p.price,
      availability: available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@id": abs(site, "/#org") },
    },
  };
}

/** JSON-LD seguro dentro de <script>: escapa "<" para que nadie cierre el tag desde un texto. */
export function serializeLd(data: Json | Json[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
