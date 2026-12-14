import { describe, expect, it } from "vitest";
import { sizeFromName } from "./size";

describe("sizeFromName", () => {
  it.each([
    ["Body de encaje cruzado talle único negro", "único"],
    ["BODY DE TUL Y PUNTILLA TALLE UNICO NEGRO", "único"],
    ["Camisolín de tul sin taza xxlarge rojo", "XXL"],
    ["CAMISOLIN DE TUL SIN TAZA XLARGE NEGRO", "XL"],
    ["Camisolín large rojo", "L"],
    ["Camisolín medium negro", "M"],
    ["Camisolín small negro", "S"],
    ["Corpiño talle 90 negro", "90"],
    ["Conjunto talle m blanco", "M"],
    ["Bombacha xl negra", "XL"],
    ["Conjunto S/M rojo", "S/M"],
    ["Corset M", "M"],
  ])("%s → %s", (name, size) => {
    expect(sizeFromName(name)).toBe(size);
  });

  it("devuelve null si el nombre no dice el talle", () => {
    expect(sizeFromName("Conjunto de tul doble tira negro")).toBeNull();
    expect(sizeFromName("Panty medias de red rojo")).toBeNull();
    expect(sizeFromName("Smallville")).toBeNull();
  });
});
