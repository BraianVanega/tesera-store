import Link from "next/link";
import { Suspense } from "react";
import { NewComboForm } from "@/components/panel/combo-forms";
import { PanelTabs, PanelTop } from "@/components/panel/top";
import { CATEGORIES } from "@/lib/catalog/categories";
import { requirePanelPage } from "@/lib/panel/session";

export default function NewComboPage() {
  return (
    <>
      <PanelTop current="productos" />
      <Suspense fallback={<main className="p-main" aria-busy="true" />}>
        <NewCombo />
      </Suspense>
      <PanelTabs current="catalogo" owner />
    </>
  );
}

async function NewCombo() {
  await requirePanelPage("OWNER");
  return (
    <main className="p-main">
      <Link className="p-hint" href="/panel/catalogo">
        ← Volver al catálogo
      </Link>
      <h1 className="p-h1">nuevo combo</h1>
      <p className="p-hint">
        El cliente ve un solo producto; a SM se le piden sus partes. El stock es el del componente
        que menos tiene, y el costo, la suma. Se crea sin publicar: después ajustás precio,
        descripción y lo publicás.
      </p>
      <NewComboForm categories={CATEGORIES.map((c) => ({ slug: c.slug, name: c.name }))} />
    </main>
  );
}
