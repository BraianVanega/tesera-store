import { describe, expect, it } from "vitest";
import { contactMatches, parseRevocationForm, revocationCode } from "./revocation";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("arrepentimiento", () => {
  it("código de trámite por pedido", () => {
    expect(revocationCode("TS-7K3QX9")).toBe("ARR-7K3QX9");
  });

  it("el email coincide sin mayúsculas; el teléfono por los últimos 7 dígitos", () => {
    const o = { customerEmail: "ana@example.com", customerPhone: "+54 9 223 555-1234" };
    expect(contactMatches(" Ana@Example.com ", o)).toBe(true);
    expect(contactMatches("otra@example.com", o)).toBe(false);
    expect(contactMatches("0223 15 555 1234", o)).toBe(true);
    expect(contactMatches("223 555 9999", o)).toBe(false);
    expect(contactMatches("551234", o)).toBe(false);
    expect(contactMatches("ana@example.com", { customerEmail: null, customerPhone: null })).toBe(
      false,
    );
    expect(contactMatches("2235551234", { customerEmail: null, customerPhone: null })).toBe(false);
  });

  it("formulario: normaliza el código y valida", () => {
    expect(parseRevocationForm(form({ code: " 7k3qx9 ", contact: "ana@example.com" }))).toEqual({
      ok: true,
      data: { code: "TS-7K3QX9", contact: "ana@example.com", reason: undefined },
    });
    expect(
      parseRevocationForm(
        form({ code: "TS-7K3QX9", contact: "ana@example.com", reason: " no me sirvió " }),
      ),
    ).toMatchObject({ ok: true, data: { reason: "no me sirvió" } });
    expect(parseRevocationForm(form({ code: "TS-0000", contact: "ana@example.com" }))).toEqual({
      ok: false,
      error: "Revisá el código: es como TS-7K3QX9.",
    });
    expect(parseRevocationForm(form({ code: "TS-7K3QX9", contact: "" }))).toEqual({
      ok: false,
      error: "Escribí el email o el teléfono de la compra.",
    });
    expect(parseRevocationForm(new FormData())).toMatchObject({ ok: false });
  });
});
