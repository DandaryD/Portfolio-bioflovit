/**
 * Configuração do Next.js do painel BioFlovit (cópia de portfólio).
 *
 * Papel no sistema: ajustes enxutos de produção para uma aplicação
 * autenticada (admin/representante/profissional). Não há páginas públicas
 * nem dependência de backend/banco durante o build: os dados vêm da API
 * em tempo de execução, no navegador, com o token da sessão.
 */

import type { NextConfig } from "next";

// poweredByHeader desligado (não anunciar o framework) e headers de
// segurança em todas as rotas: nosniff (sem adivinhar MIME), DENY (sem
// embutir em iframe — anti-clickjacking) e Referrer-Policy restritiva.
const nextConfig: NextConfig = {
  // O painel é uma aplicação autenticada: nenhuma página depende de backend
  // ou banco no ar durante o build.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
