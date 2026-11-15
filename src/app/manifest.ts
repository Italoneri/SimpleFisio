import type { MetadataRoute } from "next";

/** Deixa o aplicativo instalável na tela de início do celular (PWA). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Clínica de Fisioterapia",
    short_name: "Fisioterapia",
    description: "Suas consultas de fisioterapia na clínica-escola.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/inicio",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fffdf8",
    theme_color: "#0a5c4a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
