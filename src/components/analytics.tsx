"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { sanitizeEvent } from "@/lib/analytics";

/** Medición sin cookies ni PII; excluye las páginas sensibles (src/lib/analytics.ts, docs/07). */
export function SiteAnalytics() {
  return (
    <>
      <Analytics beforeSend={sanitizeEvent} />
      <SpeedInsights beforeSend={sanitizeEvent} />
    </>
  );
}
