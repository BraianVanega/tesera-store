import { BLOG_CATEGORIES, type Post } from "../blog/schema";
import { CATEGORIES } from "../catalog/categories";
import { config } from "../config";
import type { FreeThresholds } from "../domain/free-shipping";
import { freeShippingList, SHIPPING_ANSWER } from "./help";
import { ORG } from "./jsonld";

/**
 * `/llms.txt` (docs/09, llmstxt.org): resumen del sitio en Markdown con los enlaces clave, para que
 * los buscadores con IA entiendan qué es Tésera y qué páginas citar. Puro.
 */
export function llmsTxt(
  site: string,
  posts: Post[],
  free: FreeThresholds = config.freeShipping,
): string {
  const u = (p: string) => `${site}${p}`;
  const lines = [
    `# ${ORG.name}`,
    "",
    `> ${ORG.description} Sex shop online: succionadores, vibradores, lubricantes, lencería y más.`,
    "",
    "- Envío discreto: caja 100% neutra, sin logos ni descripción del contenido. En el resumen de la tarjeta figura TESERA.",
    `- Envíos a todo el país. CABA y GBA: llega en 24 h.${freeShippingList(free) ? ` Envío gratis ${freeShippingList(free)}.` : ""}`,
    `- Pagos: Mercado Pago (tarjetas) o transferencia, al mismo precio. Club Tésera: ${config.club.welcomeDiscountPct}% OFF en la primera compra pagando por transferencia.`,
    "- Solo para mayores de 18 años.",
    "",
    "## Ayuda",
    "",
    `- [Envíos discretos](${u("/envios-discretos")}): ${SHIPPING_ANSWER}`,
    `- [Preguntas frecuentes](${u("/preguntas-frecuentes")}): envíos, pagos, qué figura en la tarjeta y modo discreto`,
    "",
    "## Catálogo",
    "",
    `- [Sex shop online](${u("/sex-shop")}): todo el catálogo`,
    ...CATEGORIES.map((c) => `- [${c.name}](${u(`/sex-shop/${c.slug}`)})`),
    "",
    "## Guías",
    "",
    ...posts.map((p) => `- [${p.title}](${u(`/blog/${p.slug}`)}): ${p.description}`),
    "",
    "## Temas de las guías",
    "",
    ...BLOG_CATEGORIES.map(
      (c) => `- [${c.name}](${u(`/blog/categoria/${c.slug}`)}): ${c.description}`,
    ),
    "",
  ];
  return lines.join("\n");
}
