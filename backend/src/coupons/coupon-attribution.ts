/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/coupons/coupon-attribution.ts
 * ------------------------------------------------------------
 * Atribuição de pedidos a cupons: a ponte entre venda da Yampi e o
 * profissional/representante dono do cupom.
 *
 * Papel no sistema: funções transacionais compartilhadas por cupons e pelo
 * cadastro de profissional. O webhook da Yampi identifica a venda pelo
 * promocode_id numérico, não pelo código digitado; quando o cupom é
 * registrado no BioFlovit depois de a venda já ter chegado, os pedidos
 * pendentes com aquele promocode_id ganham dono aqui. Pedido já atribuído
 * nunca é roubado, e corrigir um promocode_id errado desfaz a atribuição
 * indevida antes de atribuir a certa.
 *
 * Todas as funções recebem o cliente de transação: registrar cupom e
 * atribuir pedidos é uma operação atômica só.
 * ============================================================
 */

import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** Cliente de transação do Prisma: estas funções só rodam dentro de transação. */
type Client = Prisma.TransactionClient;

/**
 * O mínimo de um cupom para atribuir pedidos: id interno, profissional dono
 * e o promocode_id da Yampi que casa com o pedido.
 */
export interface AttributableCoupon {
  id: string;
  professionalId: string;
  yampiPromocodeId: bigint;
}

/**
 * Atribui a este cupom os pedidos ainda sem atribuição com o mesmo
 * promocode_id. É o caso real do webhook chegar antes de alguém registrar o
 * cupom criado à mão na Yampi. Pedido já atribuído nunca é roubado.
 */
export async function attributeUnassignedOrders(
  tx: Client,
  coupon: AttributableCoupon,
  representativeId: string,
): Promise<number> {
  const result = await tx.order.updateMany({
    where: { promocodeId: coupon.yampiPromocodeId, couponId: null },
    data: {
      couponId: coupon.id,
      professionalId: coupon.professionalId,
      representativeId,
    },
  });
  return result.count;
}

/**
 * Correção de yampiPromocodeId: pedidos que estavam neste cupom por causa do
 * ID antigo deixam de corresponder a ele e voltam a ficar sem atribuição,
 * antes de os pedidos do ID novo serem atribuídos. Sem isso, corrigir um ID
 * digitado errado manteria vendas no profissional errado.
 */
export async function detachMismatchedOrders(
  tx: Client,
  coupon: AttributableCoupon,
): Promise<number> {
  const result = await tx.order.updateMany({
    where: {
      couponId: coupon.id,
      NOT: { promocodeId: coupon.yampiPromocodeId },
    },
    data: { couponId: null, professionalId: null, representativeId: null },
  });
  return result.count;
}

/**
 * Garante que código e promocode_id estão livres (409 se ocupados), com
 * exceção opcional do próprio cupom ao editar. Código e ID são únicos em
 * separado: dois cupons não dividem nem o texto nem o ID da Yampi, senão a
 * atribuição de venda ficaria ambígua. A constraint do banco é a garantia
 * final em corrida; aqui é o erro amigável antecipado.
 */
export async function assertCouponAvailable(
  client: Client,
  code: string,
  yampiPromocodeId: bigint,
  exceptCouponId?: string,
): Promise<void> {
  const byCode = await client.coupon.findUnique({
    where: { code },
    select: { id: true },
  });
  if (byCode && byCode.id !== exceptCouponId) {
    throw new ConflictException(
      'Já existe um cupom registrado com este código',
    );
  }
  const byYampiId = await client.coupon.findUnique({
    where: { yampiPromocodeId },
    select: { id: true },
  });
  if (byYampiId && byYampiId.id !== exceptCouponId) {
    throw new ConflictException(
      'Já existe um cupom registrado com este ID da Yampi',
    );
  }
}
