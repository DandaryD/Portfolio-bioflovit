"use client";

/**
 * Rota raiz "/" — não é uma tela de conteúdo, só um despachante de sessão.
 * Componente cliente: lê o estado de autenticação e redireciona (replace,
 * sem deixar a raiz no histórico) para o painel do papel do usuário
 * (admin/representante/profissional, via homeForRole) ou para /login.
 * Enquanto a sessão é verificada, mostra apenas o indicador de carregamento.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { InlineLoading } from "@/components/states";
import { useAuth } from "@/features/auth/auth-context";
import { homeForRole } from "@/lib/auth-routing";

/** A raiz só decide o destino: painel do papel ou login. */
export default function HomePage() {
  const { status, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "loading") return;
    router.replace(
      status === "authenticated" && user ? homeForRole(user.role) : "/login",
    );
  }, [status, user, router]);

  return (
    <main className="flex min-h-dvh items-center justify-center">
      <InlineLoading label="Verificando sua sessão…" />
    </main>
  );
}
