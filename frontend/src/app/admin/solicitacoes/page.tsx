/**
 * Rota /admin/solicitacoes — caixa de solicitações dos profissionais
 * (amostras de produto e bolsas para congresso/evento).
 * Somente o administrador vê e decide essas solicitações (aprovar,
 * recusar, concluir); o representante não tem acesso a esta tela.
 * Monta o AdminRequestsPanel. Acesso restrito ao papel ADMIN.
 */

import { AdminRequestsPanel } from "@/features/requests/requests-panel";

export default function Page() {
  return <AdminRequestsPanel />;
}
