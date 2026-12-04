import type { Metadata } from "next";

/** Lo que ve cualquiera mientras la tienda está en pre-lanzamiento (src/lib/prelaunch.ts). */
export const metadata: Metadata = {
  title: { absolute: "Tésera · muy pronto" },
  robots: { index: false, follow: false },
};

export default function MuyPronto() {
  return (
    <main className="flex min-h-dvh flex-col bg-bg text-text">
      <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 text-center">
        <span className="brand text-[44px] lg:text-[72px]">
          <span className="brand-full">Tésera</span>
          <span className="brand-neutral">Tienda</span>
        </span>
        <p className="flex items-center gap-3 text-lg text-text-2 lg:text-xl">
          <span aria-hidden className="inline-block size-2.5 rounded-full bg-accent" />
          Muy pronto · bienestar íntimo con envío discreto
        </p>
      </div>
      <p className="bg-[var(--ann-bg)] px-5 py-4 text-center text-sm font-medium text-[var(--ann-fg)]">
        Caja 100% neutra · envío discreto a todo el país
      </p>
    </main>
  );
}
