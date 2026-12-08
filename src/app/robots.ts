import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { robotsRules } from "@/lib/seo/robots";

// Reglas en src/lib/seo/robots.ts (docs/07 y docs/09). Pre-lanzamiento: src/lib/prelaunch.ts.
export default function robots(): MetadataRoute.Robots {
  return robotsRules(env().SITE_URL, Boolean(process.env.PRELAUNCH_KEY));
}
