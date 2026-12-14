import { describe, expect, it } from "vitest";
import { provinceFromCpa, provinceName } from "./postal";

const SM = [
  { id: 4, name: "Buenos Aires" },
  { id: 3, name: "Ciudad Aut. de Bs.As." },
  { id: 8, name: "Córdoba" },
  { id: 17, name: "Neuquen" },
];

describe("provincia por código postal", () => {
  it("la letra del CPA es la provincia", () => {
    expect(provinceFromCpa("B7602", SM)).toEqual({ id: 4, name: "Buenos Aires" });
    expect(provinceFromCpa(" c1425abc", SM)).toEqual({ id: 3, name: "Ciudad Aut. de Bs.As." });
    expect(provinceFromCpa("X5000", SM)?.id).toBe(8);
    expect(provinceFromCpa("Q8300", SM)?.id).toBe(17);
  });

  it("sin letra, letra que no existe o provincia que no está en la lista: null", () => {
    expect(provinceFromCpa("7602", SM)).toBeNull();
    expect(provinceFromCpa("I1234", SM)).toBeNull();
    expect(provinceFromCpa("T4000", SM)).toBeNull();
  });

  it("nombre por id", () => {
    expect(provinceName(4, SM)).toBe("Buenos Aires");
    expect(provinceName(99, SM)).toBeNull();
    expect(provinceName(null, SM)).toBeNull();
  });
});
