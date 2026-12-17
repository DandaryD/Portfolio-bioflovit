/**
 * Layout da área do representante (/representante/*): aplica-se a todas
 * as rotas filhas. RequireRole area="REPRESENTATIVE" barra quem não está
 * autenticado como representante (admin e profissional têm áreas próprias)
 * e o AppShell monta a navegação lateral do papel REPRESENTATIVE.
 * A proteção aqui é de interface/roteamento; a API também valida o papel
 * e limita os dados aos profissionais vinculados a este representante.
 */

import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { RequireRole } from "@/features/auth/require-role";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RequireRole area="REPRESENTATIVE">
      <AppShell area="REPRESENTATIVE">{children}</AppShell>
    </RequireRole>
  );
}
