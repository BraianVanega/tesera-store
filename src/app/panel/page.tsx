import { redirect } from "next/navigation";

// La bandeja de entrada del panel es "Hoy" (docs/08).
export default function PanelHome() {
  redirect("/panel/hoy");
}
