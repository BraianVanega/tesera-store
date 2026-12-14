import { describe, expect, it } from "vitest";
import { accountEmail, orderEmail } from "./order-emails";

const base = {
  code: "TS-7K3QX9",
  total: 13_210,
  paymentDueAt: new Date("2026-12-03T17:05:00Z"),
  trackingCode: null,
  orderUrl: "https://tesera.test/pedido/TS-7K3QX9?t=abc&x=<1>",
};

describe("emails de pedido", () => {
  it("transferencia: monto y vencimiento, asunto neutro", () => {
    const m = orderEmail("transfer", base);
    expect(m.subject).toBe("Tu pedido TS-7K3QX9");
    // El separador de la hora depende del ICU del entorno ("," o " a las").
    expect(m.text).toMatch(
      /Falta la transferencia de \$\u00a013\.210, antes del 3 de diciembre(,| a las) 14:05\./,
    );
    expect(m.text).toContain("Ver mi pedido: https://tesera.test/pedido/TS-7K3QX9?t=abc&x=<1>");
    expect(m.html).toContain('href="https://tesera.test/pedido/TS-7K3QX9?t=abc&#38;x=&#60;1&#62;"');
    expect(orderEmail("transfer", { ...base, paymentDueAt: null }).text).toContain("$ 13.210.");
  });

  it("pagado y enviado (con y sin seguimiento)", () => {
    expect(orderEmail("paid", base)).toMatchObject({ subject: "Tu pedido TS-7K3QX9" });
    expect(orderEmail("paid", base).text).toMatch(/^Recibimos el pago de tu pedido TS-7K3QX9/);
    const shipped = orderEmail("shipped", { ...base, trackingCode: "1234567890" });
    expect(shipped.subject).toBe("Novedades de tu compra");
    expect(shipped.text).toContain("Código de seguimiento: 1234567890.");
    expect(orderEmail("shipped", base).text).not.toContain("seguimiento:");
  });

  it("arrepentimiento: código de trámite y plazo de respuesta", () => {
    const m = orderEmail("revocation", base);
    expect(m.subject).toBe("Recibimos tu solicitud");
    expect(m.text).toContain("Tu código de trámite es ARR-7K3QX9.");
    expect(m.text).toContain("dentro de las 24 h");
  });

  it("nunca menciona el rubro", () => {
    for (const k of ["transfer", "paid", "shipped", "revocation"] as const) {
      const m = orderEmail(k, base);
      expect(`${m.subject} ${m.text} ${m.html}`).not.toMatch(/sex|íntim|juguete|lubric|vibr/i);
    }
  });
});

describe("emails de la cuenta", () => {
  const url = "https://tesera.com.ar/cuenta/x?t=abc";
  it("asuntos neutros y el link en texto y html", () => {
    for (const [kind, subject] of [
      ["verify", "Confirmá tu email"],
      ["reset", "Tu acceso"],
      ["stock", "Novedades de tu cuenta"],
    ] as const) {
      const m = accountEmail(kind, url);
      expect(m.subject).toBe(subject);
      expect(m.text).toContain(url);
      expect(m.html).toContain(url);
      expect(`${m.subject} ${m.text}`).not.toMatch(/sex|vibrador|lubricante/i);
    }
  });
});
