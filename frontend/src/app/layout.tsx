/**
 * Layout raiz do BioFlovit (App Router do Next.js): envolve TODAS as rotas,
 * públicas (/login) e os três painéis (/admin, /representante, /profissional).
 * Define o documento HTML em pt-BR, importa o tema global (globals.css) e
 * monta os Providers (React Query + autenticação) ao redor das páginas.
 * Os metadados marcam o site como não indexável (robots noindex/nofollow):
 * é um sistema interno de trabalho, não uma página pública de marketing.
 */

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "./globals.css";

// Metadados do documento: título/descrição e bloqueio de indexação
// (sistema interno; buscadores não devem listar estas páginas).
export const metadata: Metadata = {
  title: "BioFlovit",
  description:
    "Painel BioFlovit: representantes, profissionais de saúde, cupons Yampi e pedidos.",
  robots: { index: false, follow: false },
};

/**
 * Documento raiz: <html lang="pt-BR"> + Providers ao redor de tudo.
 * Os layouts de área (admin/representante/profissional) entram como
 * children, já dentro da sessão e do cache de queries.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
