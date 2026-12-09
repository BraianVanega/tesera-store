import type { PrismaClient } from "@prisma/client";
import { comboOffer, smRecipe, type SmLine } from "../domain/combo";

/**
 * Lo que se le pide a SM y lo que cuesta cada producto, combos incluidos (docs/03 "Combos").
 * Lo usan la cotización del checkout, el alta del pedido (costo para la liquidación) y el
 * despacho: los tres tienen que desarmar los combos igual.
 */

const smDropship = { where: { supplier: "SM" as const, mode: "DROPSHIP" as const } };

export type SmRecipes = {
  /** Líneas para SM por UNA unidad (null = falta algún SKU). */
  recipes: Map<string, SmLine[] | null>;
  /** Costo de SM por unidad (combo = suma de las partes). */
  costs: Map<string, number | null>;
};

export async function loadSmRecipes(db: PrismaClient, productIds: string[]): Promise<SmRecipes> {
  const rows = await db.product.findMany({
    where: { id: { in: [...new Set(productIds)] } },
    select: {
      id: true,
      offers: smDropship,
      components: { include: { product: { select: { offers: smDropship } } } },
    },
  });
  const recipes = new Map<string, SmLine[] | null>();
  const costs = new Map<string, number | null>();
  for (const r of rows) {
    const components = r.components.map((c) => ({
      quantity: c.quantity,
      offers: c.product.offers,
    }));
    recipes.set(r.id, smRecipe({ offers: r.offers, components }));
    costs.set(
      r.id,
      components.length ? (comboOffer(components)?.cost ?? null) : (r.offers[0]?.cost ?? null),
    );
  }
  return { recipes, costs };
}
