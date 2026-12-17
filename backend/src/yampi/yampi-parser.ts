/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/yampi/yampi-parser.ts
 * ------------------------------------------------------------
 * Parser e minimizador do payload do webhook de pedido da Yampi.
 *
 * Papel no sistema: transforma o JSON cru (já autenticado pelo HMAC) num
 * evento de pedido tipado e mínimo — ou reconhece evento desconhecido para
 * ser ignorado sem reenvio infinito. É a fronteira de entrada da integração:
 * só campos necessários à atribuição e aos totais são lidos; dados do
 * comprador (nome, documento, endereço, telefone), tokens e URLs do payload
 * nunca entram no objeto devolvido, logo não chegam ao banco nem ao log.
 *
 * Obrigatório é só o essencial do pedido (id, número, valor total, data de
 * criação e status); o resto é opcional, mas malformado gera erro claro
 * nomeando o campo, nunca o conteúdo.
 * ============================================================
 */

import { parseYampiDate } from './yampi-dates';

/**
 * Parser do webhook de pedido da Yampi.
 *
 * Base: payload oficial em
 * https://docs.yampi.com.br/api-reference/introduction-webhook
 * Envelope { event, time, merchant: { id, alias }, resource }, com
 * resource.promocode_id, resource.status.data.alias, resource.items.data[]
 * e resource.transactions.data[].
 *
 * Regras deste parser:
 * - Só eventos de pedido conhecidos são processados; o resto é reconhecido e
 *   ignorado, para a Yampi não ficar reenviando evento que não usamos.
 * - Obrigatório é apenas o que o payload oficial sempre traz e sem o qual o
 *   pedido não significa nada: id, number, value_total, created_at e o alias
 *   do status. Todo o resto é opcional, com erro claro se vier malformado.
 * - O resultado é MINIMIZADO por construção: cliente, CPF, endereço,
 *   telefone, tokens e URLs públicas do payload nunca são lidos para o
 *   objeto devolvido, então não têm como chegar ao banco ou ao log.
 */

/**
 * Eventos de pedido processados. Qualquer outro evento assinado é
 * reconhecido e ignorado (gravado na auditoria como ignorado), para a Yampi
 * não ficar reenviando algo que o BioFlovit não usa.
 */
export const YAMPI_ORDER_EVENTS = [
  'order.created',
  'order.updated',
  'order.paid',
  'order.status.updated',
] as const;

export type YampiOrderEvent = (typeof YAMPI_ORDER_EVENTS)[number];

/**
 * Erro de payload inválido, distinguível dos demais para o service responder
 * 400 com a mensagem do campo. A mensagem descreve o campo e o problema,
 * jamais o valor recebido.
 */
export class YampiPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'YampiPayloadError';
  }
}

/**
 * Item do pedido já minimizado: id externo opcional, título, SKU, quantidade
 * e preço unitário como string decimal de duas casas.
 */
export interface ParsedOrderItem {
  yampiItemId: bigint | null;
  title: string;
  sku: string | null;
  quantity: number;
  unitPrice: string;
}

/**
 * Evento de pedido pronto para aplicar: identificação externa, status,
 * promocode_id (undefined = campo ausente, preservar o conhecido; null =
 * pedido sem cupom), valores como strings decimais, datas em UTC, itens
 * (null = ausentes, preservar os gravados), status das transações e a versão
 * minimizada para auditoria. paidAt só nasce de evento de pagamento ou de
 * transação paga — é ele que alimenta a regra de pedido pago.
 */
export interface ParsedOrderEvent {
  kind: 'order';
  event: YampiOrderEvent;
  eventTime: Date | null;
  merchantId: bigint | null;
  merchantAlias: string | null;
  yampiOrderId: bigint;
  yampiOrderNumber: string;
  statusAlias: string;
  statusName: string | null;
  /** undefined = campo ausente no payload; null = pedido sem cupom. */
  promocodeId: bigint | null | undefined;
  valueTotal: string;
  valueProducts: string;
  valueShipment: string;
  valueDiscount: string;
  paidAt: Date | null;
  orderedAt: Date;
  /** updated_at do recurso (ou o melhor relógio disponível). */
  sourceUpdatedAt: Date;
  /** null = itens ausentes no payload; os já gravados são preservados. */
  items: ParsedOrderItem[] | null;
  transactionStatuses: string[];
  minimized: Record<string, unknown>;
}

/**
 * Evento fora da lista conhecida: guarda só o nome do evento (truncado) para
 * auditoria e idempotência, sem nenhum outro dado do corpo.
 */
export interface ParsedUnknownEvent {
  kind: 'unknown';
  event: string;
  minimized: Record<string, unknown>;
}

export type ParsedWebhook = ParsedOrderEvent | ParsedUnknownEvent;

/**
 * Guardas e leitores primitivos do parser. isRecord separa objeto de lista e
 * de null; fail lança YampiPayloadError nomeando o campo; unwrap aceita as
 * relações da Yampi tanto embrulhadas em { data: ... } quanto diretas.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(field: string, problem: string): never {
  throw new YampiPayloadError(`Webhook Yampi inválido: ${field} ${problem}`);
}

/** Relações da Yampi vêm como { data: ... }; aceita também a forma direta. */
function unwrap(value: unknown): unknown {
  if (isRecord(value) && 'data' in value) return value['data'];
  return value;
}

/**
 * ID externo obrigatório como BigInt: aceita inteiro positivo dentro da
 * precisão segura do JavaScript ou string de dígitos. optionalId trata
 * ausência, null e zero como "sem id" (null), que é como a Yampi expressa
 * pedido sem cupom.
 */
function parseId(value: unknown, field: string): bigint {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) {
      fail(field, 'deve ser um inteiro positivo dentro da precisão segura');
    }
    return BigInt(value);
  }
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  return fail(field, 'deve ser um inteiro positivo');
}

function optionalId(value: unknown, field: string): bigint | null {
  if (value === null || value === undefined || value === 0 || value === '0') {
    return null;
  }
  return parseId(value, field);
}

/** Dinheiro vira string decimal de duas casas; float não entra no banco. */
/**
 * Dinheiro como string decimal de duas casas, sem float no banco: número é
 * conferido na faixa suportada e formatado; string decimal é convertida em
 * centavos com BigInt e arredondamento meio-para-cima. optionalMoney trata
 * ausência como 0.00 para os valores acessórios (produtos, frete, desconto).
 */
function parseMoney(value: unknown, field: string): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value > 9_999_999_999.99) {
      fail(field, 'está fora do intervalo monetário suportado');
    }
    return value.toFixed(2);
  }
  if (typeof value === 'string') {
    const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
    if (!match) return fail(field, 'deve ser um número não negativo');
    // String decimal é convertida com BigInt (meio para cima), sem passar
    // por Number e perder centavos em valores grandes.
    const fraction = match[2] ?? '';
    let cents =
      BigInt(match[1] ?? '0') * 100n +
      BigInt((fraction + '00').slice(0, 2));
    if (fraction.length > 2 && Number(fraction[2]) >= 5) cents += 1n;
    if (cents > 999_999_999_999n) {
      fail(field, 'está fora do intervalo monetário suportado');
    }
    return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
  }
  return fail(field, 'deve ser um número');
}

function optionalMoney(value: unknown, field: string): string {
  return value === null || value === undefined
    ? '0.00'
    : parseMoney(value, field);
}

/**
 * Texto opcional aparado e truncado no tamanho da coluna; não-texto ou vazio
 * vira null. Truncar em vez de rejeitar: título/status longo não deve
 * derrubar o registro da venda.
 */
function optionalText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed.slice(0, maxLength);
}

/**
 * Itens do pedido: ausentes devolvem null (preservar os já gravados); lista
 * presente é o retrato completo. Título e SKU têm fontes alternativas no
 * payload; quantidade ausente vale 1 e inválida reprova; item repetido pelo
 * mesmo id externo fica com a última ocorrência, para não violar a
 * unicidade (pedido, item).
 */
function parseItems(value: unknown): ParsedOrderItem[] | null {
  if (value === null || value === undefined) return null;
  const list = unwrap(value);
  if (!Array.isArray(list)) {
    fail('resource.items', 'deve ser uma lista de itens');
  }
  const parsed = list.map((entry, index) => {
    const field = `resource.items[${index}]`;
    if (!isRecord(entry)) fail(field, 'deve ser um objeto');
    const skuRecord = unwrap(entry['sku']);
    const skuData = isRecord(skuRecord) ? skuRecord : {};
    const title =
      optionalText(skuData['title'], 500) ??
      optionalText(entry['title'], 500) ??
      'Produto sem título';
    const quantityRaw = entry['quantity'];
    const quantity =
      quantityRaw === null || quantityRaw === undefined
        ? 1
        : Number(quantityRaw);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000) {
      fail(`${field}.quantity`, 'deve ser um inteiro positivo');
    }
    return {
      yampiItemId: optionalId(entry['id'], `${field}.id`),
      title,
      sku:
        optionalText(entry['item_sku'], 120) ??
        optionalText(skuData['sku'], 120),
      quantity,
      unitPrice: optionalMoney(entry['price'], `${field}.price`),
    };
  });
  // Item repetido no mesmo payload violaria a unicidade (pedido, item);
  // vale a última ocorrência. Item sem id não tem chave e é preservado.
  return [
    ...new Map(
      parsed.map((item, i) => [item.yampiItemId?.toString() ?? `#${i}`, item]),
    ).values(),
  ];
}

interface ParsedTransaction {
  status: string;
  updatedAt: Date | null;
  createdAt: Date | null;
}

/**
 * Transações reduzidas a status e datas — o suficiente para saber se houve
 * pagamento e quando. Identificadores de cliente/cartão ficam de fora por
 * construção. Lista ausente ou entrada malformada é simplesmente ignorada.
 */
function parseTransactions(
  value: unknown,
  timezone: string,
): ParsedTransaction[] {
  const list = unwrap(value);
  if (!Array.isArray(list)) return [];
  const transactions: ParsedTransaction[] = [];
  for (const entry of list) {
    if (!isRecord(entry) || typeof entry['status'] !== 'string') continue;
    // Só status e datas: id de cliente, cartão e afins ficam de fora.
    transactions.push({
      status: entry['status'],
      updatedAt: parseYampiDate(entry['updated_at'], timezone),
      createdAt: parseYampiDate(entry['created_at'], timezone),
    });
  }
  return transactions;
}

/**
 * Ponto de entrada do parser. Entradas: payload já decodificado do JSON e
 * fuso padrão para datas sem fuso. Saída: ParsedOrderEvent ou
 * ParsedUnknownEvent; lança YampiPayloadError para pedido malformado.
 * Monta também o objeto minimizado de auditoria, com IDs e valores como
 * string e datas ISO — é só isso que a tabela de eventos guarda.
 */
export function parseYampiWebhook(
  payload: unknown,
  defaultTimezone = 'America/Sao_Paulo',
): ParsedWebhook {
  if (!isRecord(payload)) {
    throw new YampiPayloadError('Webhook Yampi inválido: corpo não é um objeto');
  }
  const event = payload['event'];
  if (typeof event !== 'string' || event.trim() === '') {
    fail('event', 'é obrigatório');
  }
  const eventName = (event as string).trim();
  if (!(YAMPI_ORDER_EVENTS as readonly string[]).includes(eventName)) {
    // Nada do corpo é guardado além do nome do evento.
    return {
      kind: 'unknown',
      event: eventName.slice(0, 80),
      minimized: { event: eventName.slice(0, 80) },
    };
  }

  const resource = payload['resource'];
  if (!isRecord(resource)) fail('resource', 'é obrigatório em evento de pedido');

  const eventTime = parseYampiDate(payload['time'], defaultTimezone);
  const merchant = isRecord(payload['merchant']) ? payload['merchant'] : {};
  const merchantId = optionalId(merchant['id'] ?? resource['merchant_id'], 'merchant.id');
  const merchantAlias = optionalText(merchant['alias'], 120);

  const yampiOrderId = parseId(resource['id'], 'resource.id');

  const numberRaw = resource['number'];
  if (
    (typeof numberRaw !== 'number' && typeof numberRaw !== 'string') ||
    String(numberRaw).trim() === ''
  ) {
    fail('resource.number', 'é obrigatório');
  }
  const yampiOrderNumber = String(numberRaw).trim().slice(0, 40);

  const statusRecord = unwrap(resource['status']);
  const status = isRecord(statusRecord) ? statusRecord : {};
  const statusAlias = optionalText(status['alias'], 80);
  if (!statusAlias) {
    fail('resource.status.data.alias', 'é obrigatório');
  }
  const statusName = optionalText(status['name'], 150);

  if (resource['value_total'] === null || resource['value_total'] === undefined) {
    fail('resource.value_total', 'é obrigatório');
  }
  const valueTotal = parseMoney(resource['value_total'], 'resource.value_total');
  const valueProducts = optionalMoney(resource['value_products'], 'resource.value_products');
  const valueShipment = optionalMoney(resource['value_shipment'], 'resource.value_shipment');
  const valueDiscount = optionalMoney(resource['value_discount'], 'resource.value_discount');

  const orderedAt = parseYampiDate(resource['created_at'], defaultTimezone);
  if (!orderedAt) fail('resource.created_at', 'é obrigatório e deve ser uma data válida');
  const resourceUpdatedAt = parseYampiDate(resource['updated_at'], defaultTimezone);
  const sourceUpdatedAt = resourceUpdatedAt ?? eventTime ?? orderedAt;

  const promocodeId =
    'promocode_id' in resource
      ? optionalId(resource['promocode_id'], 'resource.promocode_id')
      : undefined;

  const items = parseItems(resource['items']);
  const transactions = parseTransactions(resource['transactions'], defaultTimezone);
  const paidTransaction = transactions.find((t) => t.status === 'paid');

  // paidAt só nasce de order.paid ou de transação paga (regra da arquitetura).
  let paidAt: Date | null = null;
  if (paidTransaction) {
    paidAt =
      paidTransaction.updatedAt ??
      paidTransaction.createdAt ??
      eventTime ??
      sourceUpdatedAt;
  } else if (eventName === 'order.paid') {
    paidAt = eventTime ?? sourceUpdatedAt;
  }

  const minimized: Record<string, unknown> = {
    event: eventName,
    time: eventTime?.toISOString() ?? null,
    merchant: {
      id: merchantId?.toString() ?? null,
      alias: merchantAlias,
    },
    resource: {
      id: yampiOrderId.toString(),
      number: yampiOrderNumber,
      status_alias: statusAlias,
      status_name: statusName,
      ...(promocodeId === undefined
        ? {}
        : { promocode_id: promocodeId?.toString() ?? null }),
      value_total: valueTotal,
      value_products: valueProducts,
      value_shipment: valueShipment,
      value_discount: valueDiscount,
      created_at: orderedAt.toISOString(),
      updated_at: sourceUpdatedAt.toISOString(),
      paid_at: paidAt?.toISOString() ?? null,
      transactions: transactions.map((t) => ({
        status: t.status,
        updated_at: t.updatedAt?.toISOString() ?? null,
      })),
      items:
        items?.map((item) => ({
          id: item.yampiItemId?.toString() ?? null,
          title: item.title,
          sku: item.sku,
          quantity: item.quantity,
          price: item.unitPrice,
        })) ?? null,
    },
  };

  return {
    kind: 'order',
    event: eventName as YampiOrderEvent,
    eventTime,
    merchantId,
    merchantAlias,
    yampiOrderId,
    yampiOrderNumber,
    statusAlias,
    statusName,
    promocodeId,
    valueTotal,
    valueProducts,
    valueShipment,
    valueDiscount,
    paidAt,
    orderedAt,
    sourceUpdatedAt,
    items,
    transactionStatuses: transactions.map((t) => t.status),
    minimized,
  };
}
