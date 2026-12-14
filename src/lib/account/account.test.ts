import { describe, expect, it } from "vitest";
import {
  fieldErrors,
  loginSchema,
  profileSchema,
  registerSchema,
  resetSchema,
  safeNext,
} from "./forms";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password";
import { attemptKey, hashToken, newToken } from "./tokens";

describe("contraseñas", () => {
  it("hash con sal: dos hashes distintos, ambos verifican", async () => {
    const a = await hashPassword("una clave larga");
    const b = await hashPassword("una clave larga");
    expect(a).not.toBe(b);
    expect(a.startsWith("scrypt$32768$8$1$")).toBe(true);
    expect(await verifyPassword("una clave larga", a)).toBe(true);
    expect(await verifyPassword("otra clave", a)).toBe(false);
  });
  it("formato raro o hash de relleno: no entra", async () => {
    expect(await verifyPassword("x", "md5$abc")).toBe(false);
    expect(await verifyPassword("x", "scrypt$0$8$1$a$b")).toBe(false);
    expect(await verifyPassword("x", DUMMY_HASH)).toBe(false);
  });
});

describe("tokens", () => {
  it("aleatorios; en la base solo va el sha256", () => {
    const t = newToken();
    expect(t.token).toHaveLength(43);
    expect(t.hash).toBe(hashToken(t.token));
    expect(newToken().token).not.toBe(t.token);
  });
  it("claves del límite sin el dato en claro, sin importar mayúsculas", () => {
    expect(attemptKey("email", " Ana@Mail.com ")).toBe(attemptKey("email", "ana@mail.com"));
    expect(attemptKey("email", "ana@mail.com")).not.toContain("ana");
    expect(attemptKey("ip", "1.2.3.4")).not.toBe(attemptKey("email", "1.2.3.4"));
  });
});

const emptyProfile = {
  name: "",
  phone: "",
  street: "",
  streetNumber: "",
  floor: "",
  locality: "",
  postalCode: "",
  province: "",
  provinceId: "",
  deliveryNotes: "",
};

describe("formularios de la cuenta", () => {
  it("registro: email en minúsculas y contraseña de 8 o más", () => {
    expect(registerSchema.parse({ email: " Ana@Mail.com ", password: "12345678" })).toEqual({
      email: "ana@mail.com",
      password: "12345678",
    });
    const r = registerSchema.safeParse({ email: "x", password: "corta" });
    expect(r.success).toBe(false);
    expect(fieldErrors(r.error!)).toEqual({
      email: "Revisá el email.",
      password: "Usá al menos 8 caracteres.",
    });
  });
  it("login y restablecer", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
    expect(resetSchema.safeParse({ token: "x".repeat(43), password: "12345678" }).success).toBe(
      true,
    );
    expect(fieldErrors(resetSchema.safeParse({}).error!)).toHaveProperty("token");
    expect(fieldErrors(resetSchema.safeParse(null).error!)).toHaveProperty("form");
  });
  it("datos de entrega: vacíos → null, CP y teléfono validados", () => {
    const ok = profileSchema.parse({
      name: " Ana ",
      phone: "",
      street: "Colón",
      streetNumber: "1234",
      floor: "",
      locality: "Mar del Plata",
      postalCode: "7600",
      province: "Buenos Aires",
      provinceId: "2",
      deliveryNotes: "",
    });
    expect(ok).toMatchObject({
      name: "Ana",
      phone: null,
      floor: null,
      postalCode: "7600",
      provinceId: 2,
    });
    const bad = profileSchema.safeParse({
      name: "",
      phone: "abc",
      street: "",
      streetNumber: "",
      floor: "",
      locality: "",
      postalCode: "76",
      province: "",
      provinceId: "x",
      deliveryNotes: "",
    });
    expect(
      profileSchema.parse({ ...emptyProfile, phone: "223 555-1234", postalCode: "" }),
    ).toMatchObject({ phone: "223 555-1234", postalCode: null, provinceId: null });
    // El CP completo que autocompleta Chrome se acepta y se guarda con los 4 números.
    expect(profileSchema.parse({ ...emptyProfile, postalCode: "B7602XAB" }).postalCode).toBe(
      "7602",
    );
    expect(profileSchema.parse({ ...emptyProfile, postalCode: " b7602 " }).postalCode).toBe("7602");
    expect(fieldErrors(bad.error!)).toEqual({
      phone: "Revisá el teléfono.",
      postalCode: "Revisá el código postal: son 4 números, por ej. 7600.",
    });
  });
  it("volver después de entrar: solo rutas propias y nunca el panel", () => {
    expect(safeNext("/checkout")).toBe("/checkout");
    expect(safeNext("/producto/gel?x=1")).toBe("/producto/gel?x=1");
    expect(safeNext("//evil.com")).toBe("/cuenta");
    expect(safeNext("https://evil.com")).toBe("/cuenta");
    expect(safeNext("/panel/hoy")).toBe("/cuenta");
    expect(safeNext(undefined)).toBe("/cuenta");
  });
});
