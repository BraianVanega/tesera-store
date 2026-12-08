import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BlogCategoryNav, PostList, blogWrap } from "@/components/blog/post-list";
import { JsonLd } from "@/components/seo/json-ld";
import { listPosts } from "@/lib/blog/posts";
import { BLOG_CATEGORIES, blogCategoryBySlug } from "@/lib/blog/schema";
import { env } from "@/lib/env";
import { breadcrumbLd } from "@/lib/seo/jsonld";

type Props = PageProps<"/blog/categoria/[cat]">;

export function generateStaticParams() {
  return BLOG_CATEGORIES.map((c) => ({ cat: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const cat = blogCategoryBySlug((await params).cat);
  if (!cat) return {};
  return {
    title: `${cat.name} · Guías`,
    description: cat.description,
    alternates: { canonical: `/blog/categoria/${cat.slug}` },
  };
}

export default function BlogCategoryPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <BlogCategory params={params} />
    </Suspense>
  );
}

async function BlogCategory({ params }: Pick<Props, "params">) {
  const cat = blogCategoryBySlug((await params).cat);
  if (!cat) notFound();
  const posts = (await listPosts()).filter((p) => p.category === cat.slug);
  return (
    <div className={`${blogWrap} flex flex-col gap-6 pt-6 pb-12 lg:gap-8 lg:pt-10 lg:pb-20`}>
      <JsonLd
        data={breadcrumbLd(env().SITE_URL, [
          { name: "Inicio", path: "/" },
          { name: "Guías", path: "/blog" },
          { name: cat.name, path: `/blog/categoria/${cat.slug}` },
        ])}
      />
      <header className="flex max-w-[720px] flex-col gap-3">
        <h1 className="m-h2 lg:!text-[64px]">{cat.name}</h1>
        <p className="m-p lg:!text-[17px]">{cat.description}</p>
      </header>
      <BlogCategoryNav current={cat.slug} />
      <PostList posts={posts} />
    </div>
  );
}
