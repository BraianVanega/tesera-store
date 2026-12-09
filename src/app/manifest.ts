import type { MetadataRoute } from "next";

// Íconos: isotipo «El antifaz» sobre Nocturno (identidad visual). Nombre corto y neutro.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tésera",
    short_name: "Tésera",
    description: "Bienestar íntimo con envío discreto en caja neutra a todo el país.",
    lang: "es-AR",
    start_url: "/",
    display: "browser",
    background_color: "#14100E",
    theme_color: "#14100E",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { src: "/icons/icon-512.png", type: "image/png", sizes: "512x512" },
      { src: "/icons/maskable-512.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
  };
}
