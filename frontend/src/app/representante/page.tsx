/**
 * Rota /representante — dashboard inicial do representante comercial,
 * com o resumo da sua carteira (profissionais, cupons e vendas).
 * Arquivo fino de rota: monta o RepresentativeDashboardPanel.
 * Acesso restrito ao papel REPRESENTATIVE pelo layout pai.
 */

import { RepresentativeDashboardPanel } from "@/features/dashboards";

export default function Page() {
  return <RepresentativeDashboardPanel />;
}
