"use client";

/**
 * Providers globais do lado cliente, montados uma única vez no layout raiz.
 * Compõe duas camadas: o QueryClient do TanStack React Query (cache e
 * busca de dados da API) por fora e o AuthProvider (sessão do usuário) por
 * dentro, de modo que a autenticação também possa usar o cache de queries.
 * As opções padrão de retry/staleTime valem para todas as consultas do app.
 */

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";

/**
 * Monta React Query e autenticação uma única vez para o app inteiro.
 * O QueryClient nasce em useState (criado uma vez por montagem, sem
 * vazar cache entre requisições/usuários) e vale para todas as telas.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Dados considerados frescos por 30s: navegar entre telas
            // não refaz a mesma consulta à toa.
            staleTime: 30_000,
            // Não recarregar ao voltar o foco para a janela: uso
            // operacional, a tela não deve mudar sozinha sob o usuário.
            refetchOnWindowFocus: false,
            // Erro do cliente (400/401/403/404/409) não melhora com retry;
            // falha de rede/servidor ganha uma segunda tentativa.
            retry: (failureCount, error) =>
              failureCount < 1 &&
              !(error instanceof ApiError && error.status >= 400 && error.status < 500),
          },
          // Mutações (criar/editar/excluir) nunca repetem sozinhas:
          // repetir um POST poderia duplicar um cadastro.
          mutations: { retry: false },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
