import type { Metadata } from "next";

// Cuenta del Club Tésera: título neutro, fuera de buscadores y sin analytics (docs/07).
export const metadata: Metadata = {
  title: { absolute: "Mi cuenta" },
  robots: { index: false, follow: false },
};

export default function CuentaLayout({ children }: LayoutProps<"/cuenta">) {
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-6 px-5 pt-6 pb-16 lg:pt-10">
      {children}
    </div>
  );
}
