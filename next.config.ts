import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components fica desligado de propósito: toda página mostra dados de uma pessoa
  // e a CSP com nonce (src/proxy.ts) exige renderização a cada requisição.
  poweredByHeader: false,
  // Os testes de ponta a ponta sobem um segundo servidor; cada um precisa da sua pasta de build.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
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
