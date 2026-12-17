/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/yampi/yampi-webhook.service.ts
 * ------------------------------------------------------------
 * Recebimento e aplicação do webhook de pedidos da Yampi.
 *
 * Papel no sistema: é onde a venda vira pedido no BioFlovit, com três
 * proteções em camadas. Primeiro a assinatura HMAC sobre os bytes brutos:
 * inválida responde 401 e não grava nada, nem auditoria. Depois a
 * idempotência por hash do corpo: reenvio idêntico responde duplicate sem
 * reprocessar. Por fim a aplicação transacional do evento, com proteção
 * contra evento fora de ordem e atribuição pelo promocode_id.
 *
 * Atribuição é fato histórico: cupom inativo também atribui, transferência
 * de carteira posterior não reescreve venda antiga e cupom ainda não
 * registrado deixa o pedido pendente, com o promocode_id guardado para o
 * registro tardio resolver. paidAt, uma vez conhecido, nunca é apagado.
 * ============================================================
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { hashWebhookBody, verifyYampiSignature } from './yampi-hmac';
import {
  parseYampiWebhook,
  ParsedOrderEvent,
  YampiPayloadError,
} from './yampi-parser';

/**
 * Resposta ao webhook: received sempre true no sucesso e duplicate dizendo
 * se este corpo já tinha sido processado (reenvio da Yampi).
 */
export interface WebhookResult {
  received: true;
  duplicate: boolean;
}

/**
 * Recebimento do webhook: assinatura antes de tudo, idempotência por hash,
 * pedido criado/atualizado por yampiOrderId e atribuição por promocode_id.
 *
 * Assinatura inválida não grava nada — nem pedido, nem auditoria: um endpoint
 * público não pode virar depósito de lixo de quem chutar a URL.
 */
/**
 * Service do webhook. Depende do Prisma, da configuração (segredo e fuso) e
 * das funções puras de HMAC/parser. Não conhece HTTP além do corpo bruto e
 * da assinatura que o controller entrega.
 */
@Injectable()
export class YampiWebhookService {
  private readonly logger = new Logger(YampiWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  /**
   * Fluxo completo do recebimento, nesta ordem: exige segredo configurado
   * (503 sem ele), confere o HMAC antes de ler o JSON (401 sem gravar nada),
   * reconhece duplicata pelo hash do corpo, decodifica e faz o parse (400
   * para JSON ou payload inválido, com mensagem só do campo) e aplica o
   * evento ou registra o desconhecido como ignorado. Corrida de dois envios
   * idênticos: quem perde na unicidade do hash é respondido como duplicata,
   * desde que o corpo conste na auditoria.
   */
  async handle(
    rawBody: Buffer,
    signature: string | undefined,
  ): Promise<WebhookResult> {
    const secret = this.config.get('YAMPI_WEBHOOK_SECRET', { infer: true });
    if (!secret) {
      throw new ServiceUnavailableException(
        'Webhook da Yampi não configurado neste servidor',
      );
    }
    if (!verifyYampiSignature(rawBody, signature, secret)) {
      this.logger.warn('Webhook Yampi rejeitado: assinatura inválida');
      throw new UnauthorizedException('Assinatura do webhook inválida');
    }

    const bodyHash = hashWebhookBody(rawBody);
    const already = await this.prisma.webhookEvent.findUnique({
      where: { bodyHash },
      select: { id: true },
    });
    if (already) return { received: true, duplicate: true };

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as unknown;
    } catch {
      throw new BadRequestException('Corpo do webhook não é um JSON válido');
    }

    let parsed;
    try {
      parsed = parseYampiWebhook(
        payload,
        this.config.get('YAMPI_TIMEZONE', { infer: true }),
      );
    } catch (error) {
      if (error instanceof YampiPayloadError) {
        // A mensagem descreve o campo, nunca o conteúdo do payload.
        this.logger.warn(error.message);
        throw new BadRequestException(error.message);
      }
      throw error;
    }

    try {
      if (parsed.kind === 'unknown') {
        await this.prisma.webhookEvent.create({
          data: {
            bodyHash,
            eventType: parsed.event,
            yampiOrderId: null,
            status: 'IGNORED_UNKNOWN_EVENT',
            payload: parsed.minimized as Prisma.InputJsonValue,
            processedAt: new Date(),
          },
        });
      } else {
        await this.applyOrderEvent(bodyHash, parsed);
      }
    } catch (error) {
      // Dois envios idênticos ao mesmo tempo: um grava, o outro é duplicata.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // P2002 também pode ser outra unicidade (ex.: pedido em corrida);
        // só é duplicata se este corpo já estiver na auditoria.
        const recorded = await this.prisma.webhookEvent.findUnique({
          where: { bodyHash },
          select: { id: true },
        });
        if (recorded) return { received: true, duplicate: true };
      }
      throw error;
    }
    return { received: true, duplicate: false };
  }

  /**
   * Aplica o evento de pedido numa transação com a auditoria: cria ou
   * atualiza o pedido pelo yampiOrderId, substitui os itens quando o payload
   * os traz, resolve a atribuição pelo promocode_id preservando a histórica
   * quando o cupom não mudou e grava o evento processado/ignorado com o
   * payload minimizado. Evento fora de ordem não faz o estado regredir, mas
   * ainda registra um paidAt que só ele conhecia.
   */
  private async applyOrderEvent(
    bodyHash: string,
    event: ParsedOrderEvent,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { yampiOrderId: event.yampiOrderId },
      });

      let status: 'PROCESSED' | 'IGNORED_OUT_OF_ORDER' = 'PROCESSED';

      if (existing && this.isOutOfOrder(existing.lastSourceUpdateAt, event)) {
        status = 'IGNORED_OUT_OF_ORDER';
        // O estado não regride, mas um pagamento que só este evento antigo
        // conhece continua sendo um fato: paidAt é registrado se faltava.
        if (!existing.paidAt && event.paidAt) {
          await tx.order.update({
            where: { id: existing.id },
            data: { paidAt: event.paidAt },
          });
        }
      } else {
        const promocodeId =
          event.promocodeId === undefined
            ? (existing?.promocodeId ?? null)
            : event.promocodeId;
        // Atribuição é fato histórico: se o cupom do pedido não mudou,
        // transferir o profissional de carteira depois não reescreve a venda.
        const attribution =
          existing?.couponId && existing.promocodeId === promocodeId
            ? {
                couponId: existing.couponId,
                professionalId: existing.professionalId,
                representativeId: existing.representativeId,
              }
            : await this.resolveAttribution(tx, promocodeId);
        const data = {
          yampiOrderNumber: event.yampiOrderNumber,
          merchantId: event.merchantId ?? existing?.merchantId ?? null,
          merchantAlias: event.merchantAlias ?? existing?.merchantAlias ?? null,
          statusAlias: event.statusAlias,
          statusName: event.statusName,
          promocodeId,
          ...attribution,
          valueTotal: event.valueTotal,
          valueProducts: event.valueProducts,
          valueShipment: event.valueShipment,
          valueDiscount: event.valueDiscount,
          // paidAt é travado: uma vez pago, envio e entrega não o apagam, e
          // um evento posterior sem transação também não.
          paidAt: existing?.paidAt ?? event.paidAt,
          orderedAt: event.orderedAt,
          lastSourceUpdateAt: event.sourceUpdatedAt,
        };

        const order = existing
          ? await tx.order.update({ where: { id: existing.id }, data })
          : await tx.order.create({
              data: { yampiOrderId: event.yampiOrderId, ...data },
            });

        if (event.items !== null) {
          // Itens do payload são o retrato completo do pedido naquele evento.
          await tx.orderItem.deleteMany({ where: { orderId: order.id } });
          if (event.items.length > 0) {
            await tx.orderItem.createMany({
              data: event.items.map((item) => ({
                orderId: order.id,
                yampiItemId: item.yampiItemId,
                title: item.title,
                sku: item.sku,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
              })),
            });
          }
        }
      }

      await tx.webhookEvent.create({
        data: {
          bodyHash,
          eventType: event.event,
          yampiOrderId: event.yampiOrderId,
          status,
          payload: event.minimized as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });
    });
  }

  /**
   * O relógio é o updated_at do recurso na Yampi. Evento mais antigo que o
   * último aplicado não faz o pedido regredir; um order.created que chega
   * depois, com o mesmo carimbo de um evento já aplicado, também não — ele
   * descreve o começo do pedido, não o estado atual.
   */
  private isOutOfOrder(lastApplied: Date, event: ParsedOrderEvent): boolean {
    if (event.sourceUpdatedAt.getTime() < lastApplied.getTime()) return true;
    return (
      event.sourceUpdatedAt.getTime() === lastApplied.getTime() &&
      event.event === 'order.created'
    );
  }

  /**
   * Traduz promocode_id em dono: cupom registrado devolve cupom, profissional
   * e representante da carteira atual dele; sem cupom ou cupom ainda não
   * registrado devolve atribuição nula, deixando o pedido pendente para o
   * registro tardio do cupom resolver (ver coupon-attribution.ts).
   */
  private async resolveAttribution(
    tx: Prisma.TransactionClient,
    promocodeId: bigint | null,
  ): Promise<{
    couponId: string | null;
    professionalId: string | null;
    representativeId: string | null;
  }> {
    if (promocodeId === null) {
      return { couponId: null, professionalId: null, representativeId: null };
    }
    // Cupom inativo também atribui: o pedido usou o cupom, e desativar é
    // decisão operacional de hoje, não reescrita da venda.
    const coupon = await tx.coupon.findUnique({
      where: { yampiPromocodeId: promocodeId },
      include: { professional: { select: { id: true, representativeId: true } } },
    });
    if (!coupon) {
      // Cupom ainda não registrado: pedido fica sem atribuição, com o
      // promocode_id guardado para o registro tardio resolver.
      return { couponId: null, professionalId: null, representativeId: null };
    }
    return {
      couponId: coupon.id,
      professionalId: coupon.professional.id,
      representativeId: coupon.professional.representativeId,
    };
  }
}
