import "server-only";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import { parsePost, publishedPosts } from "./parse";
import type { Post } from "./schema";

/**
 * Lee `content/blog/*.mdx`. El contenido vive en el repo: cambia solo con un deploy, así que se
 * cachea al máximo. `next.config.ts` incluye la carpeta en el bundle (outputFileTracingIncludes).
 */
const DIR = path.join(process.cwd(), "content", "blog");

async function readAll(): Promise<Post[]> {
  const files = (await readdir(DIR)).filter((f) => f.endsWith(".mdx")).sort();
  return Promise.all(
    files.map(async (f) => parsePost(f.slice(0, -4), await readFile(path.join(DIR, f), "utf8"))),
  );
}

export async function listPosts(): Promise<Post[]> {
  "use cache";
  cacheLife("max");
  return publishedPosts(await readAll());
}

export async function getPost(slug: string): Promise<Post | null> {
  return (await listPosts()).find((p) => p.slug === slug) ?? null;
}
