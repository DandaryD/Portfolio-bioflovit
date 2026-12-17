/**
 * Rota dinâmica /representante/pedidos/[id] — detalhe de um pedido da
 * carteira do representante. Aguarda o id da URL e o repassa ao
 * OrderDetail compartilhado, com volta para a lista do representante.
 * Acesso restrito ao papel REPRESENTATIVE pelo layout pai; a API só
 * entrega pedidos pertencentes à carteira dele.
 */

import { OrderDetail } from "@/features/orders/order-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderDetail id={id} backHref="/representante/pedidos" />;
}
