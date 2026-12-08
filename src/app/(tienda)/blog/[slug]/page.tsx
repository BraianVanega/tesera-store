import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MdxBody } from "@/components/blog/mdx";
import { blogWrap } from "@/components/blog/post-list";
import { RelatedProducts } from "@/components/blog/related";
import { JsonLd } from "@/components/seo/json-ld";
import { formatPostDate } from "@/lib/blog/parse";
import { getPost, listPosts } from "@/lib/blog/posts";
import { AUTHORS, blogCategoryBySlug } from "@/lib/blog/schema";
import { env } from "@/lib/env";
import { blogPostingLd, breadcrumbLd, faqLd } from "@/lib/seo/jsonld";

type Props = PageProps<"/blog/[slug]">;

export async function generateStaticParams() {
  return (await listPosts()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await getPost((await params).slug);
  if (!post) return {};
  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
    },
  };
}

export default function BlogPostPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="min-h-[80vh]" />}>
      <BlogPost params={params} />
    </Suspense>
  );
}

async function BlogPost({ params }: Pick<Props, "params">) {
  const post = await getPost((await params).slug);
  if (!post) notFound();
  const site = env().SITE_URL;
  const cat = blogCategoryBySlug(post.category)!;
  const author = AUTHORS[post.author];

  return (
    <article className={`${blogWrap} flex flex-col gap-10 pt-6 pb-12 lg:gap-14 lg:pt-10 lg:pb-20`}>
      <JsonLd
        data={[
          blogPostingLd(site, post),
          faqLd(post.faq),
          breadcrumbLd(site, [
            { name: "Inicio", path: "/" },
            { name: "Guías", path: "/blog" },
            { name: cat.name, path: `/blog/categoria/${cat.slug}` },
            { name: post.title, path: `/blog/${post.slug}` },
          ]),
        ]}
      />
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-8">
        <header className="flex flex-col gap-4">
          <nav aria-label="Ruta" className="text-[13px] text-text-2">
            <Link href="/blog" className="t-link">
              Guías
            </Link>
            {" / "}
            <Link href={`/blog/categoria/${cat.slug}`} className="t-link">
              {cat.name}
            </Link>
          </nav>
          <h1 className="m-h2 lg:!text-[52px]">{post.title}</h1>
          <p className="m-0 text-[13px] text-text-2">
            Por {author.name} · Actualizado el{" "}
            <time dateTime={post.updatedAt}>{formatPostDate(post.updatedAt)}</time>
          </p>
        </header>

        <section aria-label="Respuesta corta" className="m-box flex flex-col gap-2 lg:!p-7">
          <span className="m-eyebrow">en corto</span>
          <p className="m-0 text-[17px] leading-[1.6]">{post.answer}</p>
        </section>

        <MdxBody source={post.body} />

        <section aria-labelledby="faq" className="flex flex-col gap-4">
          <h2 id="faq" className="m-h2">
            preguntas frecuentes
          </h2>
          <div className="flex flex-col gap-2">
            {post.faq.map((f) => (
              <details key={f.q} className="m-box">
                <summary className="cursor-pointer text-[16px] font-medium">{f.q}</summary>
                <p className="m-p pt-3 !text-[16px]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <p className="m-p">
          Esta guía es informativa y no reemplaza la consulta médica. Ante cualquier molestia o duda
          de salud, consultá con tu ginecólogo/a o urólogo/a.
        </p>
      </div>

      <Suspense fallback={null}>
        <RelatedProducts slugs={post.related} />
      </Suspense>
    </article>
  );
}
