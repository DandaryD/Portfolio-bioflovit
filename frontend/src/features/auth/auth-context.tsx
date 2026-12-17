"use client";

/**
 * Contexto de autenticação do painel (AuthProvider + useAuth).
 *
 * Papel no sistema: fonte única do estado da sessão na UI — status
 * (loading/authenticated/unauthenticated), usuário logado e ações de
 * login/logout/recarregar perfil/limpar sessão. Ao montar, restaura a
 * sessão pelo cookie HttpOnly (refresh silencioso de lib/api); o access
 * token JWT fica só em memória. Registra o handler de "sessão perdida"
 * para qualquer 401 definitivo derrubar a UI de volta ao login e limpar
 * o cache de queries (nenhum dado do usuário anterior vaza p/ o próximo).
 * Não há cadastro público: contas são criadas por admin/representante.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  apiRequest,
  refreshSession,
  setAccessToken,
  setSessionLostHandler,
} from "@/lib/api";
import type { AuthResponse, AuthUser } from "@/types/api";

// Estados da sessão: restaurando (loading), logado ou deslogado.
// RequireRole usa isso p/ nunca piscar conteúdo protegido.
export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

// Contrato exposto aos componentes via useAuth: status, usuário e as
// quatro ações de sessão (login, logout, reloadUser, clearSession).
interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Recarrega /auth/me (ex.: depois de editar o próprio nome). */
  reloadUser: () => Promise<void>;
  /** Limpa a sessão local sem chamar a API (ex.: após troca de senha). */
  clearSession: () => void;
}

// Contexto React; null fora do provider (useAuth transforma em erro).
const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Provedor montado na raiz do painel. Mantém status/usuário, restaura a
 * sessão no mount, liga o handler de sessão perdida e memoiza o valor
 * do contexto p/ não re-renderizar a árvore à toa.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);

// Encerra a sessão LOCAL sem chamar a API: apaga token em memória,
// usuário e todo o cache do TanStack Query. Usado no logout, na perda
// de sessão (401 definitivo) e após troca de senha.
  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus("unauthenticated");
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setSessionLostHandler(clearSession);
    return () => setSessionLostHandler(null);
  }, [clearSession]);

  useEffect(() => {
    let cancelled = false;
    // Restaura a sessão pelo cookie HttpOnly. Sem cookie válido, o
    // resultado é simplesmente "não autenticado", não um erro de tela.
    void refreshSession().then((session) => {
      if (cancelled) return;
      if (session) {
        setUser(session.user);
        setStatus("authenticated");
      } else {
        setUser(null);
        setStatus("unauthenticated");
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

// POST /auth/login com auth:false (sem token/refresh). Guarda o access
// token em memória, marca autenticado e devolve o usuário p/ a tela de
// login redirecionar ao painel do papel. Erro sobe p/ o formulário.
  const login = useCallback(async (email: string, password: string) => {
    const session = await apiRequest<AuthResponse>("/auth/login", {
      method: "POST",
      body: { email, password },
      auth: false,
    });
    setAccessToken(session.accessToken);
    setUser(session.user);
    setStatus("authenticated");
    return session.user;
  }, []);

// POST /auth/logout (backend revoga o refresh e limpa o cookie) e, mesmo
// se a API falhar, limpa a sessão local no finally.
  const logout = useCallback(async () => {
    try {
      await apiRequest<void>("/auth/logout", { method: "POST" });
    } catch {
      // Mesmo se a API não responder, a sessão local é encerrada.
    } finally {
      clearSession();
    }
  }, [clearSession]);

// GET /auth/me p/ refletir edição do próprio nome/perfil no cabeçalho
// sem exigir novo login.
  const reloadUser = useCallback(async () => {
    const me = await apiRequest<AuthUser>("/auth/me");
    setUser(me);
    setStatus("authenticated");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, login, logout, reloadUser, clearSession }),
    [status, user, login, logout, reloadUser, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Hook de acesso à sessão. Lança erro claro se usado fora do
// AuthProvider (erro de programação, não de usuário).
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth deve ser usado dentro de <AuthProvider>.");
  return context;
}
