/**
 * Rota /admin — dashboard inicial do administrador.
 * Arquivo fino de rota (padrão do projeto): só monta o painel de feature
 * AdminDashboardPanel, onde ficam os indicadores e a lógica da tela.
 * Acesso restrito ao papel ADMIN pelo layout pai (app/admin/layout.tsx).
 */

import { AdminDashboardPanel } from "@/features/dashboards";

export default function Page() {
  return <AdminDashboardPanel />;
}
