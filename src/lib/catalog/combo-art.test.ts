import { describe, expect, it } from "vitest";
import {
  ART,
  comboArtSrc,
  comboIcons,
  comboSvgLayers,
  comboTiles,
  ICONS,
  partsOrder,
  photoBox,
  shortHash,
} from "./combo-art";

describe("imagen de combo", () => {
  it("casilleros: el principal arriba y el resto en una fila, dentro del lienzo", () => {
    expect(comboTiles(1)).toEqual([{ x: 80, y: 80, w: 920, h: 1190 }]);
    const three = comboTiles(3);
    expect(three).toHaveLength(3);
    expect(three[0]).toEqual({ x: 80, y: 80, w: 920, h: 760 });
    expect(three[1]).toEqual({ x: 80, y: 880, w: 440, h: 390 });
    expect(three[2]!.x + three[2]!.w).toBeLessThanOrEqual(ART.width - 80);
    expect(comboTiles(9)).toHaveLength(4); // como mucho tres abajo
  });

  it("íconos según el nombre de cada combo", () => {
    const cases: [string, string[]][] = [
      ["Combo frío y calor (tres geles íntimos)", ["snowflake", "flame"]],
      ["Combo succión y cuidado", ["waves", "heart"]],
      ["Combo anal: primeros pasos", ["sprout"]],
      ["Combo anal: de a poco", ["steps"]],
      ["Combo primer vibrador", ["sparkle"]],
      ["Combo punto G", ["target"]],
      ["Combo a distancia", ["signal"]],
      ["Combo rosa de regalo", ["gift"]],
      ["Combo juego de a dos", ["dice"]],
      ["Combo para él (masturbador)", ["mars"]],
      ["Combo atados (esposas, látigo)", ["cuffs"]],
      ["Combo noche de masajes", ["moon"]],
      ["Combo otro", ["gift"]],
    ];
    for (const [name, icons] of cases) expect(comboIcons(name), name).toEqual(icons);
  });

  it("capas: fondo con un casillero por foto; encima el + y un círculo por ícono", () => {
    const tiles = comboTiles(3);
    const { background, overlay } = comboSvgLayers("combo-x", tiles, ["snowflake", "flame"]);
    expect(background.match(/<rect x=/g)).toHaveLength(3);
    expect(background).toContain('width="1080" height="1350"');
    expect(overlay).toContain(ICONS.snowflake);
    expect(overlay).toContain(ICONS.flame);
    expect(overlay.match(/<circle r="78"/g)).toHaveLength(2);
    expect(overlay).toContain('<circle r="40"'); // el "+"
    // Una sola foto: sin "+".
    expect(comboSvgLayers("combo-x", comboTiles(1), ["gift"]).overlay).not.toContain('r="40"');
  });

  it("orden: juguetes primero (el más caro), consumibles abajo", () => {
    const ids = partsOrder([
      { id: "lube", category: "lubricantes", price: 9_000 },
      { id: "plug", category: "anal", price: 6_000 },
      { id: "limpiador", category: "cuidado-y-bienestar", price: 4_000 },
      { id: "dados", category: "parejas", price: 8_000 },
    ]).map((p) => p.id);
    expect(ids).toEqual(["dados", "plug", "lube", "limpiador"]);
  });

  it("íconos de izquierda a derecha", () => {
    const { overlay } = comboSvgLayers("x", comboTiles(3), ["snowflake", "flame"]);
    expect(overlay.indexOf("translate(730 170)")).toBeLessThan(overlay.indexOf(ICONS.flame));
    expect(overlay).toContain("translate(730 170)");
    expect(overlay).toContain("translate(910 170)");
  });

  it("foto con aire dentro del casillero", () => {
    expect(photoBox({ x: 80, y: 80, w: 920, h: 760 })).toEqual({ x: 133, y: 133, w: 814, h: 654 });
  });

  it("la URL cambia si cambian las fotos de las partes", () => {
    expect(comboArtSrc("c1", ["a", "b"])).toBe(comboArtSrc("c1", ["a", "b"]));
    expect(comboArtSrc("c1", ["a", "b"])).not.toBe(comboArtSrc("c1", ["a", "c"]));
    expect(shortHash("x")).toMatch(/^[a-z0-9]+$/);
  });
});
