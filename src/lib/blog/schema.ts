import { z } from "zod";

/**
 * Blog SEO/GEO (docs/09). Cada artículo es un `.mdx` en `content/blog/` con frontmatter YAML que se
 * valida acá: si falta la respuesta inicial, la fecha o las preguntas frecuentes, el build falla.
 */

export const BLOG_CATEGORIES = [
  {
    slug: "guias-de-compra",
    name: "Guías de compra",
    description: "Cómo elegir succionadores, vibradores y juguetes según lo que buscás.",
  },
  {
    slug: "lubricantes",
    name: "Lubricantes",
    description: "Base agua, silicona o híbrido: cuál usar, con qué juguetes y con preservativo.",
  },
  {
    slug: "cuidado-y-seguridad",
    name: "Cuidado y seguridad",
    description: "Limpieza, guardado y materiales seguros para tus juguetes.",
  },
  {
    slug: "parejas-y-autoconocimiento",
    name: "Parejas y autoconocimiento",
    description: "Ideas para explorar con alguien o con vos, sin vueltas.",
  },
  {
    slug: "envios-y-discrecion",
    name: "Envíos y discreción",
    description: "Cómo llega tu pedido, qué figura en la tarjeta y cómo cuidamos tus datos.",
  },
] as const;

export type BlogCategorySlug = (typeof BLOG_CATEGORIES)[number]["slug"];

export function blogCategoryBySlug(slug: string) {
  return BLOG_CATEGORIES.find((c) => c.slug === slug);
}

/**
 * Firmas de los artículos. Una persona real con rol suma confianza (E-E-A-T, docs/09).
 * TODO(brai): quién firma y si hay un/a profesional que revise; mientras, firma el equipo.
 */
export const AUTHORS = {
  equipo: { name: "Equipo Tésera", role: "Asesoría de Tésera", type: "Organization" },
} as const;

export type AuthorKey = keyof typeof AUTHORS;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha en formato AAAA-MM-DD")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Fecha inválida");

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const categorySlugs = BLOG_CATEGORIES.map((c) => c.slug) as [
  BlogCategorySlug,
  ...BlogCategorySlug[],
];
const authorKeys = Object.keys(AUTHORS) as [AuthorKey, ...AuthorKey[]];

export const frontmatterSchema = z
  .object({
    title: z.string().min(10).max(70),
    /** Meta description: ≤ 155 caracteres. */
    description: z.string().min(50).max(155),
    category: z.enum(categorySlugs),
    author: z.enum(authorKeys),
    publishedAt: isoDate,
    updatedAt: isoDate,
    /** Respuesta directa a la pregunta del título, 40–60 palabras: es lo que citan las IA. */
    answer: z
      .string()
      .refine(
        (v) => wordCount(v) >= 40 && wordCount(v) <= 60,
        "La respuesta va de 40 a 60 palabras",
      ),
    faq: z
      .array(z.object({ q: z.string().min(5), a: z.string().min(20) }))
      .min(3)
      .max(5),
    /** Slugs de productos para el bloque "Para probar" (los no publicados se omiten). */
    related: z.array(z.string().min(1)).min(2).max(4),
    /** Borrador: no se publica ni entra al sitemap. */
    draft: z.boolean().default(false),
  })
  .refine((f) => f.updatedAt >= f.publishedAt, {
    message: "updatedAt no puede ser anterior a publishedAt",
    path: ["updatedAt"],
  });

export type Frontmatter = z.infer<typeof frontmatterSchema>;

export type Post = Frontmatter & { slug: string; body: string };
