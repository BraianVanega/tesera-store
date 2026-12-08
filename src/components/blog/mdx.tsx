import "server-only";
import { evaluate } from "@mdx-js/mdx";
import Link from "next/link";
import type { ComponentProps } from "react";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";

/**
 * Cuerpo MDX de un artículo, compilado en el servidor (el contenido es del repo, no de usuarios).
 * Los links internos usan <Link>; las tablas van en una caja con scroll horizontal en mobile.
 */
const components = {
  a: ({ href = "", ...rest }: ComponentProps<"a">) =>
    href.startsWith("/") ? (
      <Link href={href} {...rest} />
    ) : (
      <a href={href} target="_blank" rel="noopener noreferrer" {...rest} />
    ),
  table: (props: ComponentProps<"table">) => (
    <div className="b-table">
      <table {...props} />
    </div>
  ),
};

export async function MdxBody({ source }: { source: string }) {
  const { default: Content } = await evaluate(source, {
    ...runtime,
    remarkPlugins: [remarkGfm],
  });
  return (
    <div className="b-prose">
      <Content components={components} />
    </div>
  );
}
