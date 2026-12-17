/**
 * Roteamento e proteção de rotas por papel (ADMIN / REPRESENTATIVE /
 * PROFESSIONAL), como funções puras e testáveis.
 *
 * Papel no sistema: decide para qual painel cada usuário vai e se ele pode
 * permanecer numa área. Isto é apenas navegação/UX — o controle de acesso
 * real (quem vê o quê) é imposto pelo backend com guards e escopo por
 * usuário; esconder uma rota aqui nunca é a barreira de segurança.
 */

import type { Role } from "@/types/api";

/**
 * Roteamento por papel, isolado em funções puras para ser testável.
 * Isto é apenas navegação/UX: o controle de acesso real é do backend
 * (guards + escopo nos services), como exige o contrato.
 */

// Rota inicial ("home") de cada papel: /admin, /representante e
// /profissional. Fonte única usada após login e em redirecionamentos.
export const ROLE_HOME: Record<Role, string> = {
  ADMIN: "/admin",
  REPRESENTATIVE: "/representante",
  PROFESSIONAL: "/profissional",
};

// Entrada: papel do usuário logado. Saída: rota do painel dele.
export function homeForRole(role: Role): string {
  return ROLE_HOME[role];
}

/** O papel pode permanecer na área indicada? */
// Regra simples e estrita: cada papel só acessa a própria área
// (admin não "entra como" representante/profissional pela UI).
export function canAccessArea(role: Role, area: Role): boolean {
  return role === area;
}

// Resultado da decisão de acesso: aguardar restauração da sessão,
// permitir renderizar, ou redirecionar para `to`.
export type AuthDecision =
  | { kind: "loading" }
  | { kind: "allow" }
  | { kind: "redirect"; to: string };

/**
 * Decisão de proteção de rota:
 * - sessão ainda sendo restaurada → aguardar (nunca piscar conteúdo);
 * - sem sessão → /login;
 * - papel diferente da área → painel do próprio papel.
 */
/**
 * Decide o destino de uma rota protegida a partir do estado da sessão.
 * Entradas: status da autenticação, papel (ou null) e área da rota.
 * Saída: "loading" enquanto restaura (nunca piscar conteúdo protegido),
 * redirect p/ /login sem sessão, redirect p/ o painel do próprio papel
 * quando a área é de outro papel, ou "allow".
 */
export function decideAccess(
  status: "loading" | "authenticated" | "unauthenticated",
  role: Role | null,
  area: Role,
): AuthDecision {
  if (status === "loading") return { kind: "loading" };
  if (status === "unauthenticated" || role === null) {
    return { kind: "redirect", to: "/login" };
  }
  if (!canAccessArea(role, area)) {
    return { kind: "redirect", to: homeForRole(role) };
  }
  return { kind: "allow" };
}
