import { describe, expect, it } from "vitest";
import { CATEGORIES } from "../catalog/categories";
import { careGuideFor } from "./care";

describe("careGuideFor", () => {
  it("toda categoría tiene su guía", () => {
    for (const c of CATEGORIES) expect(careGuideFor(c.slug)).not.toBeNull();
    expect(careGuideFor("lenceria")?.slug).toBe("como-lavar-y-guardar-la-lenceria");
  });

  it("categoría desconocida: sin guía", () => {
    expect(careGuideFor("toString")).toBeNull();
    expect(careGuideFor("kits")).toBeNull();
  });
});
