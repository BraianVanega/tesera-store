import { type NextRequest, NextResponse } from "next/server";
import { verifyEmail } from "@/lib/account/service";
import { db } from "@/lib/db";

/** Link del email de confirmación: verifica y vuelve a la cuenta con un aviso. */
export async function GET(request: NextRequest) {
  const t = request.nextUrl.searchParams.get("t") ?? "";
  const ok = t.length >= 20 && t.length <= 100 && (await verifyEmail(db(), t));
  const url = new URL(`/cuenta?msg=${ok ? "verificado" : "link-vencido"}`, request.url);
  const res = NextResponse.redirect(url);
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
