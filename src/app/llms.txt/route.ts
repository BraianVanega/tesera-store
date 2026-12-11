import { listPosts } from "@/lib/blog/posts";
import { env } from "@/lib/env";
import { llmsTxt } from "@/lib/seo/llms";
import { getFreeShipping } from "@/lib/shop/data";

// Contenido del repo más los montos de envío gratis (cacheados; sin base, los de respaldo).
export async function GET() {
  return new Response(llmsTxt(env().SITE_URL, await listPosts(), await getFreeShipping()), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
