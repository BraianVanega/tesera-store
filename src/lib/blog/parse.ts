import { parse as parseYaml } from "yaml";
import { type Post, frontmatterSchema } from "./schema";

/** Slug = nombre del archivo: minúsculas, sin tildes, con guiones (docs/09). */
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class PostError extends Error {}

/** Puro: texto de un `.mdx` → artículo validado. Tira `PostError` con el detalle si algo falla. */
export function parsePost(slug: string, raw: string): Post {
  if (!SLUG_RE.test(slug)) throw new PostError(`${slug}: el slug va en minúsculas y con guiones`);
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!m) throw new PostError(`${slug}: falta el frontmatter entre ---`);
  const result = frontmatterSchema.safeParse(parseYaml(m[1]!));
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new PostError(`${slug}: ${issues.join("; ")}`);
  }
  return { ...result.data, slug, body: m[2]!.trim() };
}

/** Los publicados, del más reciente al más viejo (por actualización, después por slug). */
export function publishedPosts(posts: Post[]): Post[] {
  return posts
    .filter((p) => !p.draft)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.slug.localeCompare(b.slug));
}

/** "2026-12-08" → "8 de diciembre de 2026" (sin corrimiento por zona horaria). */
export function formatPostDate(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
}
