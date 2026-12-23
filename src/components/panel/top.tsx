import Link from "next/link";
import { signOutAction } from "@/app/panel/actions";

/** Encabezado del panel: marca, "Salir" y (en Catálogo) sus secciones. */
export function PanelTop({ current }: { current?: "productos" | "precios" | "margenes" }) {
  return (
    <>
      <header className="p-top">
        <span className="p-eyebrow">Tésera · Panel</span>
        <form action={signOutAction}>
          <button className="p-chip" type="submit">
            Salir
          </button>
        </form>
      </header>
      {current ? (
        <nav className="p-subnav flex gap-2 px-4" aria-label="Catálogo">
          <Link
            className="p-chip"
            href="/panel/catalogo"
            aria-current={current === "productos" ? "page" : undefined}
          >
            Productos
          </Link>
          <Link
            className="p-chip"
            href="/panel/catalogo/precios"
            aria-current={current === "precios" ? "page" : undefined}
          >
            Precios
          </Link>
          <Link
            className="p-chip"
            href="/panel/catalogo/margenes"
            aria-current={current === "margenes" ? "page" : undefined}
          >
            Márgenes
          </Link>
        </nav>
      ) : null}
    </>
  );
}

const TABS = [
  { key: "hoy", href: "/panel/hoy", label: "Hoy", icon: "◎", ownerOnly: false },
  { key: "pedidos", href: "/panel/pedidos", label: "Pedidos", icon: "≡", ownerOnly: false },
  { key: "stock", href: "/panel/stock", label: "Stock", icon: "▤", ownerOnly: false },
  { key: "catalogo", href: "/panel/catalogo", label: "Catálogo", icon: "▦", ownerOnly: true },
  { key: "costos", href: "/panel/costos", label: "Costos", icon: "◫", ownerOnly: true },
  { key: "ventas", href: "/panel/ventas", label: "Ventas", icon: "$", ownerOnly: true },
] as const;

/** Pestañas de abajo (barra lateral en escritorio). Catálogo solo para OWNER (docs/08). */
export function PanelTabs({
  current,
  owner,
}: {
  current: (typeof TABS)[number]["key"];
  owner: boolean;
}) {
  return (
    <nav className="p-tabbar" aria-label="Secciones">
      {/* Solo en escritorio, arriba de la barra lateral. */}
      <span className="p-brand" aria-hidden="true">
        tésera
      </span>
      {TABS.filter((t) => owner || !t.ownerOnly).map((t) => (
        <Link
          key={t.key}
          className="p-tab"
          href={t.href}
          aria-current={current === t.key ? "page" : undefined}
        >
          <span aria-hidden="true" style={{ fontSize: 16, lineHeight: 1 }}>
            {t.icon}
          </span>
          <span>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
