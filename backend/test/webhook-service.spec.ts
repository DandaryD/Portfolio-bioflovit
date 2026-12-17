/**
 * Testes do serviço de webhook da Yampi (mocks, sem banco e sem rede).
 *
 * Papel no sistema: o webhook é como as vendas entram no BioFlovit; estes
 * testes provam as garantias do processamento — assinatura HMAC conferida
 * antes de qualquer leitura/escrita, idempotência por hash do corpo,
 * atribuição por promocode_id, pedido sem cupom conhecido guardado sem
 * dono, proteção contra eventos fora de ordem e preservação de paidAt e da
 * atribuição histórica. O payload vem da fixture compartilhada.
 */
import { createHmac } from 'crypto';
import type { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../src/config/env';
import type { PrismaService } from '../src/prisma/prisma.service';
import { YampiWebhookService } from '../src/yampi/yampi-webhook.service';
import { orderPayload } from './fixtures';

const SECRET = 'segredo-de-teste-do-webhook';

// Assina o corpo bruto exatamente como a Yampi: HMAC-SHA256 com o segredo
// do webhook, digest em Base64. A assinatura é sobre os bytes, não sobre o
// JSON re-serializado — por isso o corpo vai como Buffer.
function signed(payload: unknown) {
  const body = Buffer.from(JSON.stringify(payload));
  return { body, signature: createHmac('sha256', SECRET).update(body).digest('base64') };
}

// Monta o serviço com Prisma e Config mocks. `already` simula um evento já
// registrado (reenvio); a config devolve o segredo de teste e o fuso padrão.
function makeService(tx: Record<string, unknown>, already: unknown = null) {
  const prisma = {
    webhookEvent: {
      findUnique: jest.fn().mockResolvedValue(already),
      create: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  const config = {
    get: (key: string) =>
      key === 'YAMPI_WEBHOOK_SECRET' ? SECRET : 'America/Sao_Paulo',
  };
  return {
    prisma,
    service: new YampiWebhookService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService<AppEnv, true>,
    ),
  };
}

// Transação mockada: pedido existente (ou null), cupom resolvido pelo
// promocode_id (ou null), itens substituíveis e registro de auditoria do
// evento — tudo na mesma transação no código real.
function makeTx(existing: unknown, coupon: unknown) {
  return {
    order: {
      findUnique: jest.fn().mockResolvedValue(existing),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'order-1', ...data })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'order-1', ...data })),
    },
    coupon: { findUnique: jest.fn().mockResolvedValue(coupon) },
    orderItem: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    webhookEvent: { create: jest.fn().mockResolvedValue({}) },
  };
}

const coupon = {
  id: 'coupon-1',
  professional: { id: 'prof-1', representativeId: 'rep-1' },
};

// Cenários principais:
// - Assinatura inválida: rejeita sem consultar nem gravar nada (a
//   autenticação do webhook vem antes de qualquer acesso ao banco).
// - Reenvio idêntico: reconhecido como duplicata pelo hash do corpo e não
//   reprocessado (idempotência — a Yampi pode reenviar sem duplicar venda).
// - Atribuição: o cupom é buscado por yampiPromocodeId (o webhook traz
//   promocode_id, não necessariamente o código textual) e o pedido nasce
//   com cupom/profissional/representante, valor Decimal serializado, paidAt
//   em order.paid, itens gravados e auditoria PROCESSED com payload
//   minimizado (sem CPF do comprador).
// - Cupom ainda não registrado: pedido é guardado sem atribuição (nunca
//   atribuído por chute); o registro tardio do cupom atribui depois.
// - Evento fora de ordem: não regride o estado do pedido, mas ainda
//   registra um paidAt que faltava, e a auditoria marca
//   IGNORED_OUT_OF_ORDER.
// - Evento posterior normal: atualiza status sem apagar paidAt nem trocar
//   a atribuição histórica (representante da época da venda é preservado).
describe('serviço de webhook Yampi (mocks, sem banco)', () => {
  it('assinatura inválida não consulta nem grava nada', async () => {
    const tx = makeTx(null, coupon);
    const { prisma, service } = makeService(tx);
    const { body } = signed(orderPayload());
    await expect(service.handle(body, 'assinatura-errada')).rejects.toThrow(/Assinatura/);
    expect(prisma.webhookEvent.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('reenvio idêntico é duplicata e não reprocessa', async () => {
    const tx = makeTx(null, coupon);
    const { prisma, service } = makeService(tx, { id: 'event-1' });
    const { body, signature } = signed(orderPayload());
    await expect(service.handle(body, signature)).resolves.toEqual({
      received: true,
      duplicate: true,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('atribui por promocode_id ao profissional e ao representante', async () => {
    const tx = makeTx(null, coupon);
    const { service } = makeService(tx);
    const { body, signature } = signed(orderPayload({ event: 'order.paid' }));
    await expect(service.handle(body, signature)).resolves.toEqual({
      received: true,
      duplicate: false,
    });
    expect(tx.coupon.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { yampiPromocodeId: 555n } }),
    );
    const data = tx.order.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({
      couponId: 'coupon-1',
      professionalId: 'prof-1',
      representativeId: 'rep-1',
      promocodeId: 555n,
      valueTotal: '199.90',
    });
    expect(data.paidAt).toBeInstanceOf(Date);
    expect(tx.orderItem.createMany).toHaveBeenCalled();
    const audit = tx.webhookEvent.create.mock.calls[0]![0].data;
    expect(audit.status).toBe('PROCESSED');
    expect(JSON.stringify(audit.payload)).not.toContain('00000000000');
  });

  it('cupom ainda não registrado: pedido guardado sem atribuição', async () => {
    const tx = makeTx(null, null);
    const { service } = makeService(tx);
    const { body, signature } = signed(orderPayload());
    await service.handle(body, signature);
    expect(tx.order.create.mock.calls[0]![0].data).toMatchObject({
      promocodeId: 555n,
      couponId: null,
      professionalId: null,
      representativeId: null,
    });
  });

  it('evento fora de ordem não regride o estado, mas registra paidAt que faltava', async () => {
    const existing = {
      id: 'order-1',
      promocodeId: 555n,
      couponId: 'coupon-1',
      professionalId: 'prof-1',
      representativeId: 'rep-1',
      merchantId: 123n,
      merchantAlias: 'lojaexemplo',
      paidAt: null,
      lastSourceUpdateAt: new Date('2025-01-03T00:00:00.000Z'),
    };
    const tx = makeTx(existing, coupon);
    const { service } = makeService(tx);
    const { body, signature } = signed(orderPayload({ event: 'order.paid' }));
    await service.handle(body, signature);
    expect(tx.order.update).toHaveBeenCalledTimes(1);
    const data = tx.order.update.mock.calls[0]![0].data;
    expect(Object.keys(data)).toEqual(['paidAt']);
    expect(tx.webhookEvent.create.mock.calls[0]![0].data.status).toBe(
      'IGNORED_OUT_OF_ORDER',
    );
  });

  it('paidAt e atribuição histórica não são apagados por evento posterior', async () => {
    const paidAt = new Date('2025-01-01T15:31:00.000Z');
    const existing = {
      id: 'order-1',
      promocodeId: 555n,
      couponId: 'coupon-1',
      professionalId: 'prof-1',
      representativeId: 'rep-antigo',
      merchantId: 123n,
      merchantAlias: 'lojaexemplo',
      paidAt,
      lastSourceUpdateAt: new Date('2025-01-01T15:00:00.000Z'),
    };
    const tx = makeTx(existing, coupon);
    const { service } = makeService(tx);
    const { body, signature } = signed(
      orderPayload({
        event: 'order.status.updated',
        resource: {
          status: { data: { alias: 'delivered', name: 'Entregue' } },
          updated_at: { date: '2025-01-05 10:00:00.000000', timezone: 'America/Sao_Paulo' },
          transactions: { data: [] },
        },
      }),
    );
    await service.handle(body, signature);
    const data = tx.order.update.mock.calls[0]![0].data;
    expect(data.paidAt).toBe(paidAt);
    expect(data.representativeId).toBe('rep-antigo');
    expect(data.statusAlias).toBe('delivered');
  });
});
