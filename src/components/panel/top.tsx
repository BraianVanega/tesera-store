import Link from "next/link";
import { signOutAction } from "@/app/panel/actions";

/** Encabezado del panel: marca, secciones del catálogo y "Salir". */
export function PanelTop({ current }: { current: "productos" | "margenes" }) {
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
      <nav className="flex gap-2 px-4" aria-label="Catálogo">
        <Link
          className="p-chip"
          href="/panel/catalogo"
          aria-current={current === "productos" ? "page" : undefined}
        >
          Productos
        </Link>
        <Link
          className="p-chip"
          href="/panel/catalogo/margenes"
          aria-current={current === "margenes" ? "page" : undefined}
        >
          Márgenes
        </Link>
      </nav>
    </>
  );
}
