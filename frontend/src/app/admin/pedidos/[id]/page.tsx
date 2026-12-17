/**
 * Rota dinâmica /admin/pedidos/[id] — detalhe de um pedido para o admin.
 * Server Component assíncrono: aguarda o parâmetro id da URL (Promise,
 * convenção atual do Next.js) e o repassa ao OrderDetail compartilhado,
 * com backHref apontando de volta para a lista do administrador.
 * Acesso restrito ao papel ADMIN pelo layout pai.
 */

import { OrderDetail } from "@/features/orders/order-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderDetail id={id} backHref="/admin/pedidos" />;
}
