import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ORDER_CODE_RE } from "@/lib/orders/code";
import { PanelAccessError, requirePanelAction } from "@/lib/panel/session";
import { PROOF_TYPES, readPrivateProof } from "@/lib/storage/blob";

/**
 * Comprobante de transferencia (Blob privado, docs/07). Solo con sesión del panel; la URL del
 * Blob nunca llega al navegador y la respuesta no se cachea.
 */
export async function GET(_req: Request, ctx: RouteContext<"/panel/pedidos/[code]/comprobante">) {
  try {
    await requirePanelAction("OPERATOR");
  } catch (e) {
    if (e instanceof PanelAccessError) return new Response("No encontrado", { status: 404 });
    throw e;
  }
  const { code } = await ctx.params;
  const token = env().PROOFS_BLOB_READ_WRITE_TOKEN;
  if (!ORDER_CODE_RE.test(code) || !token) return new Response("No encontrado", { status: 404 });
  const order = await db().order.findUnique({ where: { code }, select: { paymentProofUrl: true } });
  if (!order?.paymentProofUrl) return new Response("No encontrado", { status: 404 });
  const proof = await readPrivateProof(order.paymentProofUrl, token);
  if (!proof) return new Response("No encontrado", { status: 404 });
  const type = PROOF_TYPES[proof.contentType] ? proof.contentType : "application/octet-stream";
  return new Response(proof.stream, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `inline; filename="comprobante-${code}.${PROOF_TYPES[type] ?? "bin"}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
