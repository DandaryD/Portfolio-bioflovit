/**
 * Rota /profissional — dashboard inicial do profissional de saúde, com
 * o resumo das vendas feitas com o cupom dele.
 * Arquivo fino de rota: monta o ProfessionalDashboardPanel.
 * Acesso restrito ao papel PROFESSIONAL pelo layout pai.
 */

import { ProfessionalDashboardPanel } from "@/features/dashboards";

export default function Page() {
  return <ProfessionalDashboardPanel />;
}
