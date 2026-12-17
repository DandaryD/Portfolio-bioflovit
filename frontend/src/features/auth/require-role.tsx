"use client";

/**
 * Guarda de rota por papel (componente RequireRole).
 *
 * Papel no sistema: envolve as páginas de cada área (/admin,
 * /representante, /profissional) e aplica a decisão pura de
 * lib/auth-routing: enquanto a sessão restaura, mostra só "verificando
 * sessão" (nada do painel); sem sessão, redireciona ao login; papel de
 * outra área vai p/ o painel dele. É navegação/UX — a autorização real
 * (escopo de dados) é do backend em cada endpoint.
 */

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { InlineLoading } from "@/components/states";
import { useAuth } from "@/features/auth/auth-context";
import { decideAccess } from "@/lib/auth-routing";
import type { Role } from "@/types/api";

/**
 * Proteção de rota por papel. Enquanto a sessão é restaurada, nada do
 * painel é renderizado. O controle de acesso real é do backend; aqui é
 * apenas navegação correta para cada papel.
 */
/**
 * Entradas: área exigida (Role) e filhos (a página). Saída: filhos só
 * quando a decisão é "allow"; nos demais casos, tela de espera enquanto
 * o efeito dispara router.replace p/ o destino decidido.
 */
export function RequireRole({ area, children }: { area: Role; children: ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  const decision = decideAccess(status, user?.role ?? null, area);

  useEffect(() => {
    if (decision.kind === "redirect") router.replace(decision.to);
  }, [decision, router]);

  if (decision.kind !== "allow") {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <InlineLoading label="Verificando sua sessão…" />
      </main>
    );
  }
  return <>{children}</>;
}
