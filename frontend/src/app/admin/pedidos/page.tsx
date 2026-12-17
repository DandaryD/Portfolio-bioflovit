/**
 * Rota /admin/pedidos — lista de pedidos (vendas Yampi) para o admin.
 * Reusa o OrdersPanel compartilhado entre os três papéis, parametrizado
 * com area="ADMIN" e o caminho base desta área para montar os links de
 * detalhe. Acesso restrito ao papel ADMIN pelo layout pai.
 */

import { OrdersPanel } from "@/features/orders/orders-panel";

export default function Page() {
  return <OrdersPanel area="ADMIN" basePath="/admin/pedidos" />;
}
