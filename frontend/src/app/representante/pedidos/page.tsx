/**
 * Rota /representante/pedidos — pedidos/vendas atribuídos aos cupons
 * dos profissionais deste representante.
 * Reusa o OrdersPanel compartilhado, com area="REPRESENTATIVE" e o
 * caminho base desta área. Acesso restrito ao papel REPRESENTATIVE.
 */

import { OrdersPanel } from "@/features/orders/orders-panel";

export default function Page() {
  return <OrdersPanel area="REPRESENTATIVE" basePath="/representante/pedidos" />;
}
