import type { Metadata } from "next";
import { BlogCategoryNav, PostList, blogWrap } from "@/components/blog/post-list";
import { JsonLd } from "@/components/seo/json-ld";
import { listPosts } from "@/lib/blog/posts";
import { env } from "@/lib/env";
import { breadcrumbLd } from "@/lib/seo/jsonld";

export const metadata: Metadata = {
  title: "Guías de bienestar íntimo: juguetes, lubricantes y cuidado",
  description:
    "Guías claras para elegir juguetes y lubricantes, cuidarlos y comprar con envío discreto. Respuestas directas, sin vueltas.",
  alternates: { canonical: "/blog" },
};

export default async function BlogPage() {
  const posts = await listPosts();
  return (
    <div className={`${blogWrap} flex flex-col gap-6 pt-6 pb-12 lg:gap-8 lg:pt-10 lg:pb-20`}>
      <JsonLd
        data={breadcrumbLd(env().SITE_URL, [
          { name: "Inicio", path: "/" },
          { name: "Guías", path: "/blog" },
        ])}
      />
      <header className="flex max-w-[720px] flex-col gap-3">
        <h1 className="m-h2 lg:!text-[72px]">guías</h1>
        <p className="m-p lg:!text-[17px]">
          Cómo elegir, usar y cuidar tus juguetes y lubricantes. Respuestas directas, escritas por
          quienes te asesoran en Tésera.
        </p>
      </header>
      <BlogCategoryNav />
      <PostList posts={posts} />
    </div>
  );
}
