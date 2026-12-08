import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { listPosts } from "@/lib/blog/posts";
import { env } from "@/lib/env";
import { sitemapEntries } from "@/lib/seo/sitemap";
import { getCatalog } from "@/lib/shop/data";

// Se arma por pedido (la base nunca se consulta en el build); el catálogo sale de la caché.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [products, posts] = await Promise.all([getCatalog(), listPosts()]);
  return sitemapEntries(env().SITE_URL, products, posts);
}
