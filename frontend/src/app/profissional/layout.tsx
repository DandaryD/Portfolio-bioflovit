/**
 * Layout da área do profissional de saúde (/profissional/*): aplica-se
 * a todas as rotas filhas. RequireRole area="PROFESSIONAL" barra quem
 * não está autenticado como profissional e o AppShell monta a navegação
 * lateral do papel PROFESSIONAL (a mais enxuta dos três painéis).
 * A proteção aqui é de interface/roteamento; a API também valida o papel
 * e só entrega os dados do próprio profissional.
 */

import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { RequireRole } from "@/features/auth/require-role";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RequireRole area="PROFESSIONAL">
      <AppShell area="PROFESSIONAL">{children}</AppShell>
    </RequireRole>
  );
}
