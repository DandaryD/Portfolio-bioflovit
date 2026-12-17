/**
 * Rota /profissional/pedidos — "Meus pedidos": vendas realizadas com o
 * cupom deste profissional. Reusa o OrdersPanel compartilhado, com
 * area="PROFESSIONAL" e o caminho base desta área.
 * Acesso restrito ao papel PROFESSIONAL pelo layout pai.
 */

import { OrdersPanel } from "@/features/orders/orders-panel";

export default function Page() {
  return <OrdersPanel area="PROFESSIONAL" basePath="/profissional/pedidos" />;
}
