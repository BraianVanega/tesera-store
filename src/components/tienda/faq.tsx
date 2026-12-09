import type { Faq } from "@/lib/seo/help";

/** Preguntas frecuentes desplegables (mismo estilo que las guías del blog). */
export function FaqList({ items }: { items: Faq[] }) {
  return (
    <div className="flex flex-col gap-2">
      {items.map((f) => (
        <details key={f.q} className="m-box">
          <summary className="cursor-pointer text-[16px] font-medium">{f.q}</summary>
          <p className="m-p pt-3 !text-[16px]">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
