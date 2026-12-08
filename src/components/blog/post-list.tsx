import Link from "next/link";
import { formatPostDate } from "@/lib/blog/parse";
import { BLOG_CATEGORIES, type Post, blogCategoryBySlug } from "@/lib/blog/schema";

export const blogWrap = "mx-auto w-full max-w-[1280px] px-5 lg:px-14";

/** Chips de categorías del blog; `current` marca la activa. */
export function BlogCategoryNav({ current }: { current?: string }) {
  const links = [{ slug: undefined, name: "Todo" }, ...BLOG_CATEGORIES];
  return (
    <nav
      aria-label="Temas"
      className="-mx-5 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:flex-wrap lg:px-0"
    >
      {links.map((c) => (
        <Link
          key={c.name}
          href={c.slug ? `/blog/categoria/${c.slug}` : "/blog"}
          aria-current={c.slug === current ? "true" : undefined}
          className="f-chip"
        >
          {c.name}
        </Link>
      ))}
    </nav>
  );
}

export function PostList({ posts }: { posts: Post[] }) {
  if (posts.length === 0) {
    return <p className="m-box m-p">Todavía no hay artículos en este tema.</p>;
  }
  return (
    <ul className="grid gap-4 lg:grid-cols-2 lg:gap-5">
      {posts.map((p) => (
        <li key={p.slug}>
          <Link
            href={`/blog/${p.slug}`}
            className="m-box flex h-full flex-col gap-3 text-text no-underline lg:!p-7"
          >
            <span className="m-eyebrow">{blogCategoryBySlug(p.category)?.name}</span>
            <span className="m-h3 lg:!text-[24px]">{p.title}</span>
            <span className="m-p">{p.description}</span>
            <span className="mt-auto text-[13px] text-text-2">
              Actualizado el {formatPostDate(p.updatedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
