/**
 * Quién entra al panel (allowlist de la tabla `User`, docs/08). Usa .env.local.
 *
 *   pnpm panel:user add <email> --role OWNER|OPERATOR
 *   pnpm panel:user remove <email>
 *   pnpm panel:user list
 *
 * Sacar a alguien corta su acceso en el próximo request (el rol se relee en cada página/acción).
 */
import { parseArgs } from "node:util";
import { z } from "zod";
import { scriptDb } from "./lib/db";

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: { role: { type: "string", default: "OPERATOR" } },
});

const db = scriptDb();
/** a***@gmail.com: los emails no se imprimen completos (docs/07). */
const mask = (email: string) => email.replace(/^(.).*(@.*)$/, "$1***$2");

async function main() {
  const [command, rawEmail] = positionals;
  if (command === "list") {
    for (const u of await db.user.findMany({ orderBy: { role: "asc" } })) {
      console.log(`${u.role.padEnd(8)} ${mask(u.email)}`);
    }
    return;
  }
  const email = z.string().trim().toLowerCase().pipe(z.email()).safeParse(rawEmail);
  if (!email.success) throw new Error("Uso: pnpm panel:user add|remove <email> [--role OWNER]");

  if (command === "add") {
    const role = z.enum(["OWNER", "OPERATOR"]).parse(args.role?.toUpperCase());
    await db.user.upsert({
      where: { email: email.data },
      create: { email: email.data, role },
      update: { role },
    });
    console.log(`Con acceso: ${mask(email.data)} (${role})`);
  } else if (command === "remove") {
    const r = await db.user.deleteMany({ where: { email: email.data } });
    console.log(r.count ? `Sin acceso: ${mask(email.data)}` : "Ese email no tenía acceso.");
  } else {
    throw new Error("Comandos: add <email> --role OWNER|OPERATOR · remove <email> · list");
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
