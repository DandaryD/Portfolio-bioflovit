/**
 * Testes das peças puras da integração Yampi (sem banco, sem rede).
 *
 * Papel no sistema: trava a fronteira com a Yampi — verificação de
 * assinatura do webhook, parser/minimização do payload, conversão de datas
 * no formato PHP da Yampi e normalizações de cadastro (e-mail, cupom,
 * registro, WhatsApp, IDs). Se algo aqui mudar sem querer, venda pode ser
 * aceita sem assinatura, dado do comprador pode vazar para o banco ou
 * valor/ID pode perder precisão.
 */
import { createHmac } from 'crypto';
import {
  isValidWhatsapp,
  normalizeCouponCode,
  normalizeEmail,
  normalizeRegistrationNumber,
  normalizeWhatsapp,
  parseYampiId,
} from '../src/common/normalization';
import { money, paidOrderWhere } from '../src/common/serializers';
import { parseYampiDate } from '../src/yampi/yampi-dates';
import { hashWebhookBody, verifyYampiSignature } from '../src/yampi/yampi-hmac';
import { parseYampiWebhook, YampiPayloadError } from '../src/yampi/yampi-parser';
import { orderPayload } from './fixtures';

// Assinatura: aceita só HMAC-SHA256 Base64 do corpo bruto com o segredo
// certo. Rejeita assinatura de outro corpo, de outro segredo, ausente ou
// malformada; até um espaço a mais no corpo invalida (prova que a
// conferência é sobre os bytes recebidos). O hash de idempotência
// (SHA-256 hex, 64 chars) é estável para os mesmos bytes e muda com eles.
describe('assinatura do webhook Yampi', () => {
  const secret = 'segredo-de-teste-do-webhook';
  const body = Buffer.from(JSON.stringify(orderPayload()));

  it('aceita HMAC-SHA256 Base64 do corpo bruto', () => {
    const signature = createHmac('sha256', secret).update(body).digest('base64');
    expect(verifyYampiSignature(body, signature, secret)).toBe(true);
  });

  it('rejeita assinatura de outro corpo, outro segredo, ausente ou malformada', () => {
    const other = createHmac('sha256', secret).update('outro').digest('base64');
    const wrongSecret = createHmac('sha256', 'outro-segredo').update(body).digest('base64');
    expect(verifyYampiSignature(body, other, secret)).toBe(false);
    expect(verifyYampiSignature(body, wrongSecret, secret)).toBe(false);
    expect(verifyYampiSignature(body, undefined, secret)).toBe(false);
    expect(verifyYampiSignature(body, '!!!', secret)).toBe(false);
  });

  it('um espaço a mais no corpo invalida a assinatura', () => {
    const signature = createHmac('sha256', secret).update(body).digest('base64');
    expect(verifyYampiSignature(Buffer.concat([body, Buffer.from(' ')]), signature, secret)).toBe(false);
  });

  it('hash de idempotência é estável e sensível aos bytes', () => {
    expect(hashWebhookBody(body)).toBe(hashWebhookBody(Buffer.from(body)));
    expect(hashWebhookBody(body)).not.toBe(hashWebhookBody(Buffer.from('x')));
    expect(hashWebhookBody(body)).toHaveLength(64);
  });
});

// Parser: transforma o payload oficial no objeto minimizado gravável.
// - Extrai pedido, promocode_id, status, valores como string decimal,
//   itens e datas convertidas do fuso da loja para UTC; IDs viram BigInt.
// - Minimização: nome/e-mail/CPF/telefone/endereço/token do comprador e o
//   customer_id não sobrevivem ao parser (LGPD: só atribuímos a venda).
// - paidAt nasce de order.paid ou de transação `paid` (com a data dela),
//   nunca de um status solto como "enviado".
// - promocode_id ausente (undefined = sem informação, preserva o que já
//   existe) é diferente de null (pedido sem cupom).
// - Evento desconhecido é ignorado sem guardar o corpo.
// - Pedido sem id/status/total ou com dinheiro negativo é rejeitado.
// - Dinheiro em string não passa por float: arredonda meio-centavo para
//   cima, preserva valores grandes exatos e rejeita acima do Decimal(12,2).
// - Item repetido no payload não viola a unicidade (vale a última versão).
describe('parser do webhook Yampi', () => {
  it('extrai pedido, cupom, itens e valores do payload oficial', () => {
    const parsed = parseYampiWebhook(orderPayload());
    if (parsed.kind !== 'order') throw new Error('esperava pedido');
    expect(parsed.yampiOrderId).toBe(1000001n);
    expect(parsed.yampiOrderNumber).toBe('123456789012');
    expect(parsed.promocodeId).toBe(555n);
    expect(parsed.statusAlias).toBe('waiting_payment');
    expect(parsed.valueTotal).toBe('199.90');
    expect(parsed.paidAt).toBeNull();
    expect(parsed.items).toEqual([
      { yampiItemId: 111n, title: 'Produto Exemplo', sku: 'SKU123', quantity: 2, unitPrice: '90.00' },
    ]);
    // 12:00 em America/Sao_Paulo é 15:00 UTC.
    expect(parsed.orderedAt.toISOString()).toBe('2025-01-01T15:00:00.000Z');
  });

  it('minimiza: nenhum dado do comprador sobrevive ao parser', () => {
    const parsed = parseYampiWebhook(orderPayload());
    const serialized = JSON.stringify(parsed.minimized);
    for (const pii of ['Cliente Exemplo', 'cliente@exemplo.com', '00000000000', 'Rua Exemplo', 'token-secreto', '987654']) {
      expect(serialized).not.toContain(pii);
    }
  });

  it('paidAt nasce de order.paid e de transação paga, não de status solto', () => {
    const paid = parseYampiWebhook(orderPayload({ event: 'order.paid' }));
    if (paid.kind !== 'order') throw new Error('pedido');
    expect(paid.paidAt).not.toBeNull();

    const viaTransaction = parseYampiWebhook(
      orderPayload({
        event: 'order.updated',
        resource: {
          transactions: {
            data: [
              {
                id: 9,
                status: 'paid',
                created_at: { date: '2025-01-01 12:30:00.000000', timezone: 'America/Sao_Paulo' },
                updated_at: { date: '2025-01-01 12:31:00.000000', timezone: 'America/Sao_Paulo' },
              },
            ],
          },
        },
      }),
    );
    if (viaTransaction.kind !== 'order') throw new Error('pedido');
    expect(viaTransaction.paidAt?.toISOString()).toBe('2025-01-01T15:31:00.000Z');

    const shipped = parseYampiWebhook(
      orderPayload({ resource: { status: { data: { alias: 'shipped', name: 'Enviado' } } } }),
    );
    if (shipped.kind !== 'order') throw new Error('pedido');
    expect(shipped.paidAt).toBeNull();
  });

  it('distingue promocode_id ausente de pedido sem cupom', () => {
    const semCupom = parseYampiWebhook(orderPayload({ resource: { promocode_id: null } }));
    if (semCupom.kind !== 'order') throw new Error('pedido');
    expect(semCupom.promocodeId).toBeNull();

    const payload = orderPayload();
    delete (payload.resource as Record<string, unknown>)['promocode_id'];
    const ausente = parseYampiWebhook(payload);
    if (ausente.kind !== 'order') throw new Error('pedido');
    expect(ausente.promocodeId).toBeUndefined();
    expect(JSON.stringify(ausente.minimized)).not.toContain('undefined');
  });

  it('evento desconhecido é ignorado sem guardar o corpo', () => {
    const parsed = parseYampiWebhook({ event: 'cart.reminder', resource: { cpf: '00000000000' } });
    expect(parsed.kind).toBe('unknown');
    expect(JSON.stringify(parsed.minimized)).not.toContain('00000000000');
  });

  it('rejeita pedido sem id, status ou total, e dinheiro negativo', () => {
    expect(() => parseYampiWebhook(orderPayload({ resource: { id: undefined } }))).toThrow(YampiPayloadError);
    expect(() => parseYampiWebhook(orderPayload({ resource: { status: { data: {} } } }))).toThrow(/status/);
    expect(() => parseYampiWebhook(orderPayload({ resource: { value_total: undefined } }))).toThrow(/value_total/);
    expect(() => parseYampiWebhook(orderPayload({ resource: { value_total: -1 } }))).toThrow(YampiPayloadError);
  });

  it('dinheiro em string não passa por float', () => {
    const parsed = parseYampiWebhook(orderPayload({ resource: { value_total: '1.005' } }));
    if (parsed.kind !== 'order') throw new Error('pedido');
    expect(parsed.valueTotal).toBe('1.01');
    const grande = parseYampiWebhook(orderPayload({ resource: { value_total: '9999999999.99' } }));
    if (grande.kind !== 'order') throw new Error('pedido');
    expect(grande.valueTotal).toBe('9999999999.99');
    expect(() =>
      parseYampiWebhook(orderPayload({ resource: { value_total: '9999999999.995' } })),
    ).toThrow(YampiPayloadError);
  });

  it('item repetido não viola a unicidade', () => {
    const item = { id: 111, item_sku: 'A', quantity: 1, price: 10, sku: { data: { title: 'A' } } };
    const parsed = parseYampiWebhook(
      orderPayload({ resource: { items: { data: [item, { ...item, quantity: 3 }] } } }),
    );
    if (parsed.kind !== 'order') throw new Error('pedido');
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items?.[0]?.quantity).toBe(3);
  });
});

// Datas e normalização:
// - Datas Yampi: objeto PHP {date, timezone}, texto sem fuso (assume o fuso
//   padrão da loja) e offset explícito convertem para o mesmo instante UTC;
//   lixo vira null em vez de exceção.
// - Normalizações de cadastro: e-mail minúsculo sem espaços, cupom
//   maiúsculo, registro só dígitos, WhatsApp com DDI 55 só dígitos (com ou
//   sem +55/máscara) e validação de WhatsApp curto demais.
// - ID Yampi acima de 2^53 continua exato via BigInt; zero, texto e valor
//   acima do BIGINT são recusados.
// - Regra única de "pedido pago" (paidAt preenchido e status fora de
//   cancelled/refused) e serialização de dinheiro (null vira "0.00").
describe('datas e normalização', () => {
  it('converte objeto PHP, texto sem fuso e offset', () => {
    expect(
      parseYampiDate({ date: '2025-01-01 12:00:00.000000', timezone: 'America/Sao_Paulo' }, 'UTC')?.toISOString(),
    ).toBe('2025-01-01T15:00:00.000Z');
    expect(parseYampiDate('2025-01-01 12:00:00', 'America/Sao_Paulo')?.toISOString()).toBe(
      '2025-01-01T15:00:00.000Z',
    );
    expect(parseYampiDate({ date: '2025-01-01 12:00:00', timezone: '-03:00' }, 'UTC')?.toISOString()).toBe(
      '2025-01-01T15:00:00.000Z',
    );
    expect(parseYampiDate('lixo', 'UTC')).toBeNull();
  });

  it('normaliza e-mail, cupom, registro e WhatsApp', () => {
    expect(normalizeEmail('  Ana@Exemplo.COM ')).toBe('ana@exemplo.com');
    expect(normalizeCouponCode(' bio10 ')).toBe('BIO10');
    expect(normalizeRegistrationNumber('123.456 ')).toBe('123456');
    expect(normalizeWhatsapp('(11) 98765-4321')).toBe('5511987654321');
    expect(normalizeWhatsapp('+55 11 98765-4321')).toBe('5511987654321');
    expect(isValidWhatsapp('123')).toBe(false);
  });

  it('ID Yampi grande continua exato e inválido é recusado', () => {
    expect(parseYampiId('9007199254740993')).toBe(9007199254740993n);
    expect(() => parseYampiId('0')).toThrow();
    expect(() => parseYampiId('12a')).toThrow();
    expect(() => parseYampiId('99999999999999999999')).toThrow();
  });

  it('regra de pedido pago e dinheiro serializado', () => {
    expect(paidOrderWhere).toEqual({
      paidAt: { not: null },
      statusAlias: { notIn: ['cancelled', 'refused'] },
    });
    expect(money(null)).toBe('0.00');
    expect(money('1234.5')).toBe('1234.50');
  });
});
