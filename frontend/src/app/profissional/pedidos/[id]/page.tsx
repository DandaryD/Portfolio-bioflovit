/**
 * Rota dinâmica /profissional/pedidos/[id] — detalhe de um pedido feito
 * com o cupom do profissional. Aguarda o id da URL e o repassa ao
 * OrderDetail compartilhado, com volta para a lista do profissional.
 * Acesso restrito ao papel PROFESSIONAL pelo layout pai.
 */

import { OrderDetail } from "@/features/orders/order-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderDetail id={id} backHref="/profissional/pedidos" />;
}
