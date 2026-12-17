"use client";

/**
 * Casca (shell) visual dos três painéis autenticados: barra lateral de
 * navegação + área de conteúdo. Cada layout de área (admin, representante,
 * profissional) monta este componente com o seu papel, e o menu exibido é
 * o daquele papel — itens de outro painel simplesmente não aparecem.
 * Também exporta a marca (Brand), reusada na tela de login.
 * Componente cliente: depende de rota atual, sessão e ação de sair.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Leaf,
  LogOut,
  ClipboardList,
  ShoppingBag,
  Stethoscope,
  Ticket,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import { ROLE_LABELS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { Role } from "@/types/api";

/** Item do menu lateral: rota, rótulo, ícone e se o destaque de
 * "página atual" exige correspondência exata da rota. */
interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

/**
 * Menu de cada papel — é aqui que a navegação difere entre os painéis:
 * - ADMIN: gestão completa (representantes, profissionais, cupons,
 *   pedidos, solicitações dos profissionais e a própria conta);
 * - REPRESENTATIVE: só a própria carteira (meus profissionais, cupons,
 *   pedidos) e o perfil — sem solicitações nem gestão de representantes;
 * - PROFESSIONAL: o mais enxuto (meus pedidos, solicitações, perfil).
 * O Dashboard usa exact para não ficar destacado nas sub-rotas.
 */
const NAVIGATION: Record<Role, NavItem[]> = {
  ADMIN: [
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/admin/representantes", label: "Representantes", icon: Users },
    { href: "/admin/profissionais", label: "Profissionais", icon: Stethoscope },
    { href: "/admin/cupons", label: "Cupons", icon: Ticket },
    { href: "/admin/pedidos", label: "Pedidos", icon: ShoppingBag },
    { href: "/admin/solicitacoes", label: "Solicitações", icon: ClipboardList },
    { href: "/admin/conta", label: "Minha conta", icon: User },
  ],
  REPRESENTATIVE: [
    { href: "/representante", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/representante/profissionais", label: "Meus profissionais", icon: Stethoscope },
    { href: "/representante/cupons", label: "Cupons", icon: Ticket },
    { href: "/representante/pedidos", label: "Pedidos", icon: ShoppingBag },
    { href: "/representante/perfil", label: "Meu perfil", icon: User },
  ],
  PROFESSIONAL: [
    { href: "/profissional", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/profissional/pedidos", label: "Meus pedidos", icon: ShoppingBag },
    { href: "/profissional/solicitacoes", label: "Solicitações", icon: ClipboardList },
    { href: "/profissional/perfil", label: "Meu perfil", icon: User },
  ],
};

/** Marca BioFlovit (ícone de folha + nome), reusada no menu e no login. */
export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <Leaf className="size-5" aria-hidden />
      BioFlovit
    </span>
  );
}

/**
 * Estrutura dos painéis autenticados conforme o papel (area):
 * em telas grandes, barra lateral fixa à esquerda; no celular, a barra
 * vira faixa superior com menu rolável na horizontal. O conteúdo da
 * página entra em <main>, com largura máxima para leitura confortável.
 */
export function AppShell({ area, children }: { area: Role; children: ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const items = NAVIGATION[area];

  // Destaque do item atual: exato no Dashboard, por prefixo nas demais
  // rotas (ex.: /admin/pedidos/123 mantém "Pedidos" destacado).
  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  // Sair: encerra a sessão no contexto/API e volta ao login sem deixar
  // a página interna no histórico (replace).
  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="bg-sidebar text-sidebar-foreground lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <Brand className="text-lg" />
          <Button
            variant="ghost"
            size="sm"
            className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground lg:hidden"
            onClick={() => void handleLogout()}
          >
            <LogOut aria-hidden />
            Sair
          </Button>
        </div>

        <nav aria-label="Navegação principal" className="px-3 pb-3 lg:flex-1">
          <ul className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
            {items.map((item) => (
              <li key={item.href} className="shrink-0">
                <Link
                  href={item.href}
                  aria-current={isActive(item) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    isActive(item)
                      ? "bg-sidebar-accent text-sidebar-foreground"
                      : "text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                  )}
                >
                  <item.icon className="size-4 shrink-0" aria-hidden />
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="hidden border-t border-sidebar-border px-5 py-4 lg:block">
          {user ? (
            <div className="mb-3 min-w-0">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-sidebar-muted">{user.email}</p>
              <p className="mt-1 text-xs text-sidebar-muted">{ROLE_LABELS[user.role]}</p>
            </div>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start px-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
            onClick={() => void handleLogout()}
          >
            <LogOut aria-hidden />
            Sair
          </Button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {children}
      </main>
    </div>
  );
}
