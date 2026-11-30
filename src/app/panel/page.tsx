import { redirect } from "next/navigation";

// Por ahora la única vista del panel es Catálogo (Fase 5.5); el resto llega en la Fase 7.
export default function PanelHome() {
  redirect("/panel/catalogo");
}
