import type { Metadata } from "next";
import "./panel.css";

// Panel interno: fuera de buscadores, título de pestaña neutro y sin analytics (docs/07, docs/08).
export const metadata: Metadata = {
  title: { absolute: "Panel" },
  robots: { index: false, follow: false },
};

export default function PanelLayout({ children }: LayoutProps<"/panel">) {
  return <div className="p-shell">{children}</div>;
}
