"use server";

import { clientIp } from "@/lib/account/session";
import { db } from "@/lib/db";
import { parseRevocationForm } from "@/lib/domain/revocation";
import { requestRevocation } from "@/lib/orders/revocation";

export type RevocationState = {
  error?: string;
  requestCode?: string;
  already?: boolean;
  values?: { code: string; contact: string; reason: string };
};

export async function revocationAction(
  _prev: RevocationState,
  form: FormData,
): Promise<RevocationState> {
  const values = {
    code: String(form.get("code") ?? ""),
    contact: String(form.get("contact") ?? ""),
    reason: String(form.get("reason") ?? ""),
  };
  const parsed = parseRevocationForm(form);
  if (!parsed.ok) return { error: parsed.error, values };
  const r = await requestRevocation(db(), parsed.data, await clientIp());
  if (!r.ok) return { error: r.error, values };
  return { requestCode: r.requestCode, already: r.already };
}
