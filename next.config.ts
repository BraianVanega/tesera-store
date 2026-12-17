import type { NextConfig } from "next";

/**
 * Headers de seguridad (Fase 10). `Referrer-Policy: same-origin`: ninguna URL de producto viaja a
 * otro sitio (Mercado Pago, Google, WhatsApp) en el Referer: es parte de la discreción (docs/07).
 * CSP solo en producción (en dev Next necesita eval). Sin nonce: los scripts inline de Next
 * obligan a 'unsafe-inline'; igual corta scripts y conexiones a dominios ajenos.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://vercel.live",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com https://vercel.live https://vercel.com",
  "font-src 'self' data: https://vercel.live",
  "connect-src 'self' https://vercel.live wss://ws-us3.pusher.com",
  "frame-src https://vercel.live",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Content-Security-Policy", value: csp }]
    : []),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false,
  // El indicador de dev va abajo a la izquierda y tapa el antifaz flotante (DiscreteFab).
  devIndicators: false,
  // "kits" dejó de ser categoría (Brai, 09/12): sus productos se repartieron entre otras.
  async redirects() {
    return [{ source: "/sex-shop/kits", destination: "/sex-shop", permanent: true }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  partialPrefetching: true,
  // Los artículos del blog se leen del disco en el servidor (src/lib/blog/posts.ts).
  outputFileTracingIncludes: { "/**": ["./content/blog/**/*.mdx"] },
  // Fotos sin el optimizador de Vercel: al agotarse el cupo del plan gratis devuelve 402 y la tienda
  // queda sin fotos (17/12). Salen directo de /img/<id>: ya son WebP livianos y se cachean en el CDN.
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
