import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components fica desligado de propósito: toda página mostra dados de uma pessoa
  // e a CSP com nonce (src/proxy.ts) exige renderização a cada requisição.
  poweredByHeader: false,
  // O indicador de desenvolvimento do Next usa estilo embutido, que a CSP bloqueia: ele vira uma
  // caixa cinza por cima do nome da clínica na demonstração pelo túnel.
  devIndicators: false,
  // Demonstração pelo túnel HTTPS (README): em desenvolvimento o Next só aceita pedidos de
  // "localhost", então o endereço do Cloudflare Tunnel precisa estar liberado. O 192.168.*.* é o
  // celular na mesma rede Wi-Fi, abrindo o notebook pelo IP.
  allowedDevOrigins: ["*.trycloudflare.com", "192.168.*.*"],
  // Os testes de ponta a ponta sobem um segundo servidor; cada um precisa da sua pasta de build.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // O service worker não passa pelo proxy; sem cache, uma versão nova chega logo a todos os celulares.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Content-Security-Policy", value: "default-src 'self'" },
        ],
      },
    ];
  },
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
