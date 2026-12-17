/**
 * Layout da área do administrador (/admin/*): aplica-se a todas as rotas
 * filhas. RequireRole area="ADMIN" barra quem não está autenticado como
 * administrador (representantes e profissionais não entram nesta área) e
 * o AppShell monta a navegação lateral própria do papel ADMIN.
 * A proteção aqui é de interface/roteamento; a API também valida o papel.
 */

import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { RequireRole } from "@/features/auth/require-role";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RequireRole area="ADMIN">
      <AppShell area="ADMIN">{children}</AppShell>
    </RequireRole>
  );
}
