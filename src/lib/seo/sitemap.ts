import type { MetadataRoute } from "next";
import { BLOG_CATEGORIES, type Post } from "../blog/schema";
import { CATEGORIES } from "../catalog/categories";
import { HELP_UPDATED } from "./help";

/**
 * Entradas del sitemap (docs/09): home, catálogo, categorías, productos publicados, páginas de
 * ayuda, guías y temas.
 * Nunca rutas sensibles (carrito, checkout, pedido, panel). Puro: lo usa `src/app/sitemap.ts`.
 */
export function sitemapEntries(
  site: string,
  products: { slug: string }[],
  posts: Post[],
): MetadataRoute.Sitemap {
  const u = (p: string) => `${site}${p}`;
  const lastPost = posts
    .map((p) => p.updatedAt)
    .sort()
    .at(-1);
  return [
    { url: u("/"), changeFrequency: "weekly", priority: 1 },
    { url: u("/sex-shop"), changeFrequency: "daily", priority: 0.9 },
    ...CATEGORIES.map((c) => ({
      url: u(`/sex-shop/${c.slug}`),
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...products.map((p) => ({
      url: u(`/producto/${p.slug}`),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    {
      url: u("/envios-discretos"),
      lastModified: HELP_UPDATED,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: u("/preguntas-frecuentes"),
      lastModified: HELP_UPDATED,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: u("/blog"),
      changeFrequency: "weekly",
      priority: 0.6,
      ...(lastPost ? { lastModified: lastPost } : {}),
    },
    ...BLOG_CATEGORIES.map((c) => ({
      url: u(`/blog/categoria/${c.slug}`),
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
    ...posts.map((p) => ({
      url: u(`/blog/${p.slug}`),
      lastModified: p.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
