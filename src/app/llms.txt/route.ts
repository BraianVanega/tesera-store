import { listPosts } from "@/lib/blog/posts";
import { env } from "@/lib/env";
import { llmsTxt } from "@/lib/seo/llms";

// Contenido del repo (sin base): se genera en el build.
export async function GET() {
  return new Response(llmsTxt(env().SITE_URL, await listPosts()), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
