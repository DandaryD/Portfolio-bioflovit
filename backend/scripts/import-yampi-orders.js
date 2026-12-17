'use strict';

/**
 * Importador de vendas antigas da Yampi (JS puro CommonJS, sem ts-node).
 *
 * Uso na raiz do app, com as variáveis no arquivo de ambiente do painel:
 *
 *   node --env-file=config/.env scripts/import-yampi-orders.js --dry-run
 *   node --env-file=config/.env scripts/import-yampi-orders.js [--since=YYYY-MM-DD]
 *
 * SEMPRE rode --dry-run primeiro: ele lê a Yampi e o banco, relata as
 * contagens e não grava nada.
 *
 * Fontes oficiais (consultadas em 2026-12-16):
 * - Listar pedidos: GET /{alias}/orders, include=items,status,transactions,
 *   promocode, limit máximo 100, filtro date=created_at:INICIO|FIM:
 *   https://docs.yampi.com.br/api-reference/pedidos/pedido/listar-pedidos.md
 * - Paginação por scroll_id (scroll=true na 1ª chamada, scroll_id nas
 *   seguintes, data: [] no fim):
 *   https://docs.yampi.com.br/api-reference/pagination/introduction.md
 * - Autenticação por headers User-Token + User-Secret-Key (integração
 *   interna): https://docs.yampi.com.br/auth/auth-user-token.md
 * - Formato do recurso de pedido (promocode_id, status.data.alias,
 *   items, transactions, value_*): mesmo do webhook,
 *   https://docs.yampi.com.br/api-reference/introduction-webhook
 *
 * DUPLICAÇÃO CONSCIENTE: o parsing e as regras de upsert/atribuição vivem em
 * TypeScript acoplados ao Nest (src/yampi/yampi-parser.ts, yampi-dates.ts e
 * yampi-webhook.service.ts). Este script roda solto no servidor, sem build,
 * então replica fielmente aquelas regras em JS puro. Se uma regra mudar lá,
 * mude aqui também — os testes em test/import-yampi.spec.ts travam o
 * comportamento esperado dos dois lados.
 *
 * Regras herdadas do webhook:
 * - Upsert idempotente por yampiOrderId; estado nunca regride (relógio =
 *   updated_at do recurso); paidAt nunca é apagado e nasce só de transação
 *   `paid` (aqui não há evento order.paid).
 * - Atribuição por promocode_id casando com Coupon.yampiPromocodeId (cupom
 *   inativo também atribui); sem cupom conhecido, entra sem atribuição.
 *   Atribuição já gravada com o mesmo promocode_id é fato histórico e não
 *   é reescrita.
 * - Minimização: cliente/CPF/endereço/telefone/token nunca são lidos para
 *   o objeto gravado nem para o log. include NÃO pede customer nem
 *   shipping_address.
 * - Erro num pedido não aborta os demais: é contado e listado por ID.
 *
 * Credenciais só de variáveis de ambiente; valores nunca são logados.
 */

// Limites operacionais: página de até 100 pedidos (máximo da API),
// teto de páginas como trava de segurança contra paginação infinita e
// timeout de 30s por chamada HTTP para não travar o operador.
const PAGE_LIMIT = 100;
const MAX_PAGES = 10000;
const FETCH_TIMEOUT_MS = 30000;

/* ------------------------------------------------------------------ */
/* Datas — réplica de src/yampi/yampi-dates.ts                         */
/* ------------------------------------------------------------------ */

// Formatos de data aceitos: "parede" sem fuso (YYYY-MM-DD HH:mm:ss[.fração],
// como o PHP da Yampi devolve) e ISO com offset/Z explícito.
const WALL_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?$/;
const WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/;

// Testa se o texto é um fuso IANA válido (ex.: America/Sao_Paulo) usando o
// próprio Intl; fuso inválido cai para o padrão da loja em vez de quebrar.
function isIanaTimezone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// Calcula o deslocamento (ms) de um fuso IANA num instante, formatando o
// instante naquele fuso e relendo os campos como se fossem UTC. É o truque
// padrão para converter horário de parede -> UTC sem biblioteca de datas,
// respeitando horário de verão quando existir.
function timezoneOffsetMs(timeZone, instant) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const read = (type) =>
    Number((parts.find((part) => part.type === type) || {}).value || '0');
  const asUtc = Date.UTC(
    read('year'),
    read('month') - 1,
    read('day'),
    read('hour') % 24,
    read('minute'),
    read('second'),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

// Converte horário de parede no fuso dado para o instante UTC correto:
// chuta o instante, corrige pelo deslocamento do fuso e corrige de novo
// (a segunda passada resolve viradas de horário de verão). Frações de
// segundo são truncadas para milissegundos. Inválido devolve null.
function parseWallTime(value, timeZone) {
  const match = WALL_TIME.exec(value.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction] = match;
  const milliseconds = fraction
    ? Number(fraction.padEnd(3, '0').slice(0, 3))
    : 0;
  const guess = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    milliseconds,
  );
  const zone = isIanaTimezone(timeZone) ? timeZone : 'America/Sao_Paulo';
  let instant = guess - timezoneOffsetMs(zone, guess);
  const corrected = guess - timezoneOffsetMs(zone, instant);
  if (corrected !== instant) instant = corrected;
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Porta de entrada das datas Yampi: aceita texto ISO com offset, texto sem
// fuso (assume o fuso padrão da loja) e o objeto PHP {date, timezone},
// onde timezone pode ser IANA ou offset fixo (+HH:MM/-HH:MM). Qualquer
// outra coisa devolve null — quem chama decide se a data era obrigatória.
function parseYampiDate(value, defaultTimezone) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (WITH_OFFSET.test(trimmed)) {
      const date = new Date(trimmed);
      return Number.isNaN(date.getTime()) ? null : date;
    }
    return parseWallTime(trimmed, defaultTimezone);
  }
  if (typeof value === 'object' && value !== null) {
    const date = value.date;
    if (typeof date !== 'string') return null;
    const timezone =
      typeof value.timezone === 'string' && value.timezone !== ''
        ? value.timezone
        : defaultTimezone;
    const offset = /^([+-])(\d{2}):(\d{2})$/.exec(timezone);
    if (offset) {
      const wall = parseWallTime(date, 'UTC');
      if (!wall) return null;
      const sign = offset[1] === '-' ? -1 : 1;
      const minutes = sign * (Number(offset[2]) * 60 + Number(offset[3]));
      return new Date(wall.getTime() - minutes * 60000);
    }
    return parseWallTime(date, timezone);
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Parsing do recurso — réplica de src/yampi/yampi-parser.ts           */
/* (sem envelope de evento: aqui o recurso vem direto da listagem)     */
/* ------------------------------------------------------------------ */

// Erro de payload malformado: distingue "este pedido veio quebrado"
// (contado e listado, importação continua) de erro operacional (rede,
// credencial, banco), que aborta a execução.
class ImportPayloadError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImportPayloadError';
  }
}

// Verdadeiro só para objeto simples (não null, não lista): base das
// checagens defensivas sobre o JSON externo, que não é confiável.
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Lança ImportPayloadError nomeando o campo e o problema, sem ecoar o
// valor recebido (que poderia conter dado do comprador).
function fail(field, problem) {
  throw new ImportPayloadError(`Pedido Yampi inválido: ${field} ${problem}`);
}

// Desembrulha o invólucro { data: ... } que a Yampi usa nas relações
// (status, items, transactions, promocode); sem invólucro, devolve como veio.
function unwrap(value) {
  if (isRecord(value) && 'data' in value) return value.data;
  return value;
}

// ID externo obrigatório -> BigInt exato. Número só é aceito dentro da
// precisão segura do JavaScript; texto só com dígitos e sem zero à
// esquerda. Assim ID grande nunca é arredondado silenciosamente.
function parseId(value, field) {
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

// ID opcional: null/ausente/zero significam "sem vínculo" e viram null;
// qualquer outro valor precisa passar pela validação estrita de parseId.
function optionalId(value, field) {
  if (value === null || value === undefined || value === 0 || value === '0') {
    return null;
  }
  return parseId(value, field);
}

// Dinheiro -> string decimal com 2 casas, nunca float solto. Número é
// conferido no intervalo do Decimal(12,2); texto é convertido via BigInt
// em centavos com arredondamento meio-para-cima na terceira casa, para
// "1.005" virar "1.01" sem erro binário. Negativo ou acima do teto: erro.
function parseMoney(value, field) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value > 9999999999.99) {
      fail(field, 'está fora do intervalo monetário suportado');
    }
    return value.toFixed(2);
  }
  if (typeof value === 'string') {
    const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
    if (!match) return fail(field, 'deve ser um número não negativo');
    const fraction = match[2] || '';
    let cents =
      BigInt(match[1] || '0') * 100n + BigInt((fraction + '00').slice(0, 2));
    if (fraction.length > 2 && Number(fraction[2]) >= 5) cents += 1n;
    if (cents > 999999999999n) {
      fail(field, 'está fora do intervalo monetário suportado');
    }
    return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
  }
  return fail(field, 'deve ser um número');
}

// Valor monetário opcional (produtos/frete/desconto): ausente vira "0.00",
// presente segue a mesma validação do total.
function optionalMoney(value, field) {
  return value === null || value === undefined
    ? '0.00'
    : parseMoney(value, field);
}

// Texto opcional saneado: não-texto ou vazio vira null; o restante é
// aparado e truncado no tamanho da coluna, para não estourar o banco.
function optionalText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed.slice(0, maxLength);
}

// Itens do pedido: null/ausente devolve null ("sem informação", preserva
// os itens já gravados); lista presente é validada item a item (título com
// fallback, quantidade inteira positiva, preço decimal) e deduplicada por
// yampiItemId — vale a última ocorrência, sem violar a unicidade no banco.
function parseItems(value) {
  if (value === null || value === undefined) return null;
  const list = unwrap(value);
  if (!Array.isArray(list)) fail('items', 'deve ser uma lista de itens');
  const parsed = list.map((entry, index) => {
    const field = `items[${index}]`;
    if (!isRecord(entry)) fail(field, 'deve ser um objeto');
    const skuRecord = unwrap(entry.sku);
    const skuData = isRecord(skuRecord) ? skuRecord : {};
    const title =
      optionalText(skuData.title, 500) ||
      optionalText(entry.title, 500) ||
      'Produto sem título';
    const quantity =
      entry.quantity === null || entry.quantity === undefined
        ? 1
        : Number(entry.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1000000) {
      fail(`${field}.quantity`, 'deve ser um inteiro positivo');
    }
    return {
      yampiItemId: optionalId(entry.id, `${field}.id`),
      title,
      sku: optionalText(entry.item_sku, 120) || optionalText(skuData.sku, 120),
      quantity,
      unitPrice: optionalMoney(entry.price, `${field}.price`),
    };
  });
  return [
    ...new Map(
      parsed.map((item, i) => [
        item.yampiItemId ? item.yampiItemId.toString() : `#${i}`,
        item,
      ]),
    ).values(),
  ];
}

// Transações: só interessam status e datas (para derivar o paidAt);
// nenhum dado de pagamento/comprador é aproveitado. Entradas malformadas
// são ignoradas em vez de derrubar o pedido inteiro.
function parseTransactions(value, timezone) {
  let list = unwrap(value);
  // A doc de listagem descreve transactions.data como objeto; o webhook
  // traz lista. Aceita os dois sem inventar dado.
  if (isRecord(list)) list = [list];
  if (!Array.isArray(list)) return [];
  const transactions = [];
  for (const entry of list) {
    if (!isRecord(entry) || typeof entry.status !== 'string') continue;
    transactions.push({
      status: entry.status,
      updatedAt: parseYampiDate(entry.updated_at, timezone),
      createdAt: parseYampiDate(entry.created_at, timezone),
    });
  }
  return transactions;
}

/**
 * Recurso de pedido da listagem -> objeto minimizado gravável.
 * Mesmos obrigatórios do parser do webhook: id, number, value_total,
 * created_at e status alias. Lança ImportPayloadError se malformado.
 */
function parseOrderResource(resource, defaultTimezone = 'America/Sao_Paulo') {
  if (!isRecord(resource)) fail('resource', 'deve ser um objeto');

  const yampiOrderId = parseId(resource.id, 'id');

  const numberRaw = resource.number;
  if (
    (typeof numberRaw !== 'number' && typeof numberRaw !== 'string') ||
    String(numberRaw).trim() === ''
  ) {
    fail('number', 'é obrigatório');
  }
  const yampiOrderNumber = String(numberRaw).trim().slice(0, 40);

  const statusRecord = unwrap(resource.status);
  const status = isRecord(statusRecord) ? statusRecord : {};
  const statusAlias = optionalText(status.alias, 80);
  if (!statusAlias) fail('status.data.alias', 'é obrigatório');
  const statusName = optionalText(status.name, 150);

  if (resource.value_total === null || resource.value_total === undefined) {
    fail('value_total', 'é obrigatório');
  }
  const valueTotal = parseMoney(resource.value_total, 'value_total');
  const valueProducts = optionalMoney(resource.value_products, 'value_products');
  const valueShipment = optionalMoney(resource.value_shipment, 'value_shipment');
  const valueDiscount = optionalMoney(resource.value_discount, 'value_discount');

  const orderedAt = parseYampiDate(resource.created_at, defaultTimezone);
  if (!orderedAt) fail('created_at', 'é obrigatório e deve ser uma data válida');
  const sourceUpdatedAt =
    parseYampiDate(resource.updated_at, defaultTimezone) || orderedAt;

  // Na listagem, promocode_id é campo do recurso; se ausente, tenta o
  // include promocode.data.id antes de declarar "sem informação".
  let promocodeId;
  if ('promocode_id' in resource) {
    promocodeId = optionalId(resource.promocode_id, 'promocode_id');
  } else {
    const promo = unwrap(resource.promocode);
    promocodeId =
      isRecord(promo) && 'id' in promo
        ? optionalId(promo.id, 'promocode.data.id')
        : undefined;
  }

  const items = parseItems(resource.items);
  const transactions = parseTransactions(resource.transactions, defaultTimezone);
  const paidTransaction = transactions.find((t) => t.status === 'paid');
  const paidAt = paidTransaction
    ? paidTransaction.updatedAt || paidTransaction.createdAt || sourceUpdatedAt
    : null;

  return {
    yampiOrderId,
    yampiOrderNumber,
    merchantId: optionalId(resource.merchant_id, 'merchant_id'),
    statusAlias,
    statusName,
    promocodeId, // undefined = ausente; null = sem cupom
    valueTotal,
    valueProducts,
    valueShipment,
    valueDiscount,
    paidAt,
    orderedAt,
    sourceUpdatedAt,
    items, // null = ausentes; preserva os gravados
  };
}

/* ------------------------------------------------------------------ */
/* Decisão de upsert — réplica das regras de yampi-webhook.service.ts  */
/* ------------------------------------------------------------------ */

/**
 * Decide o que fazer com um pedido parseado dado o existente (ou null) e o
 * mapa promocodeId(string) -> { couponId, professionalId, representativeId }.
 * Função pura: não toca banco nem rede.
 * Retorna { action: 'create'|'update'|'skip-out-of-order', data, attributed }
 * onde data é o payload do Order (sem yampiOrderId) e attributed indica se
 * o resultado final tem cupom atribuído.
 */
// (Detalhes da decisão no bloco acima; resumo das regras aplicadas aqui:
// fora de ordem não regride mas completa paidAt; promocode_id ausente
// preserva o gravado; atribuição histórica com o mesmo promocode_id é
// mantida; sem cupom conhecido, entra sem dono; paidAt gravado nunca é
// apagado; merchantId/merchantAlias ausentes preservam os existentes.)
function planOrderUpsert(existing, parsed, couponsByPromocodeId, merchantAlias) {
  if (
    existing &&
    parsed.sourceUpdatedAt.getTime() < existing.lastSourceUpdateAt.getTime()
  ) {
    // Estado não regride; paidAt que só esta cópia antiga conhece é fato.
    const patch =
      !existing.paidAt && parsed.paidAt ? { paidAt: parsed.paidAt } : null;
    return {
      action: 'skip-out-of-order',
      data: patch,
      attributed: Boolean(existing.couponId),
    };
  }

  const promocodeId =
    parsed.promocodeId === undefined
      ? existing
        ? existing.promocodeId
        : null
      : parsed.promocodeId;

  let attribution;
  if (
    existing &&
    existing.couponId &&
    existing.promocodeId === promocodeId
  ) {
    attribution = {
      couponId: existing.couponId,
      professionalId: existing.professionalId,
      representativeId: existing.representativeId,
    };
  } else if (promocodeId === null) {
    attribution = { couponId: null, professionalId: null, representativeId: null };
  } else {
    attribution = couponsByPromocodeId.get(promocodeId.toString()) || {
      couponId: null,
      professionalId: null,
      representativeId: null,
    };
  }

  const data = {
    yampiOrderNumber: parsed.yampiOrderNumber,
    merchantId:
      parsed.merchantId !== null
        ? parsed.merchantId
        : existing
          ? existing.merchantId
          : null,
    merchantAlias:
      merchantAlias || (existing ? existing.merchantAlias : null),
    statusAlias: parsed.statusAlias,
    statusName: parsed.statusName,
    promocodeId,
    couponId: attribution.couponId,
    professionalId: attribution.professionalId,
    representativeId: attribution.representativeId,
    valueTotal: parsed.valueTotal,
    valueProducts: parsed.valueProducts,
    valueShipment: parsed.valueShipment,
    valueDiscount: parsed.valueDiscount,
    paidAt: existing && existing.paidAt ? existing.paidAt : parsed.paidAt,
    orderedAt: parsed.orderedAt,
    lastSourceUpdateAt: parsed.sourceUpdatedAt,
  };

  return {
    action: existing ? 'update' : 'create',
    data,
    attributed: Boolean(attribution.couponId),
  };
}

/* ------------------------------------------------------------------ */
/* CLI / ambiente                                                      */
/* ------------------------------------------------------------------ */

// Argumentos da CLI: somente --dry-run (lê e relata, não grava) e
// --since=YYYY-MM-DD (histórico a partir da data, validada como data real).
// Qualquer outro argumento aborta com a sintaxe de uso — erro de digitação
// nunca vira importação de verdade por acidente.
function parseArgs(argv) {
  const options = { dryRun: false, since: null };
  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg.startsWith('--since=')) {
      const value = arg.slice('--since='.length);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new Error('--since deve ser uma data YYYY-MM-DD');
      }
      const date = new Date(`${value}T00:00:00Z`);
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        throw new Error('--since deve ser uma data válida YYYY-MM-DD');
      }
      options.since = value;
    } else {
      throw new Error(
        `Argumento desconhecido: ${arg}. Uso: import-yampi-orders.js [--dry-run] [--since=YYYY-MM-DD]`,
      );
    }
  }
  return options;
}

// Ambiente: exige YAMPI_ALIAS, YAMPI_USER_TOKEN, YAMPI_USER_SECRET_KEY e
// DATABASE_URL (esta última é consumida pelo Prisma Client); opcionais
// YAMPI_API_BASE_URL e YAMPI_TIMEZONE têm padrão da loja. O erro cita só os
// NOMES ausentes — valores de credencial nunca são ecoados nem logados.
function readEnv(env) {
  const required = [
    'YAMPI_ALIAS',
    'YAMPI_USER_TOKEN',
    'YAMPI_USER_SECRET_KEY',
    'DATABASE_URL',
  ];
  const missing = required.filter((name) => !(env[name] || '').trim());
  if (missing.length > 0) {
    throw new Error(
      `Variáveis obrigatórias ausentes: ${missing.join(', ')}. ` +
        'Configure-as no ambiente do servidor (nunca no chat) e tente de novo.',
    );
  }
  return {
    alias: env.YAMPI_ALIAS.trim(),
    token: env.YAMPI_USER_TOKEN.trim(),
    secretKey: env.YAMPI_USER_SECRET_KEY.trim(),
    baseUrl: (env.YAMPI_API_BASE_URL || 'https://api.dooki.com.br/v2')
      .trim()
      .replace(/\/+$/, ''),
    timezone: (env.YAMPI_TIMEZONE || 'America/Sao_Paulo').trim(),
  };
}

// Data de hoje (YYYY-MM-DD) no fuso da loja: fecha o intervalo do filtro
// --since na API sem depender do fuso do servidor.
function todayInTimezone(timezone) {
  // en-CA formata como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: isIanaTimezone(timezone) ? timezone : 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

// Monta a URL da listagem: include só com items,status,transactions,
// promocode — de propósito SEM customer nem shipping_address, para o dado
// do comprador nem trafegar (minimização desde a origem). Paginação por
// scroll (scroll=true + scroll_id) e filtro de período quando há --since.
function buildOrdersUrl(config, options, scrollId, page) {
  const url = new URL(
    `${config.baseUrl}/${encodeURIComponent(config.alias)}/orders`,
  );
  url.searchParams.set('include', 'items,status,transactions,promocode');
  url.searchParams.set('limit', String(PAGE_LIMIT));
  url.searchParams.set('scroll', 'true');
  if (scrollId) url.searchParams.set('scroll_id', scrollId);
  if (page) url.searchParams.set('page', String(page));
  if (options.since) {
    url.searchParams.set(
      'date',
      `created_at:${options.since}|${todayInTimezone(config.timezone)}`,
    );
  }
  return url;
}

/* ------------------------------------------------------------------ */
/* Busca paginada (fetch injetável para teste sem rede)                */
/* ------------------------------------------------------------------ */

// Busca uma página com autenticação por headers (User-Token +
// User-Secret-Key) e timeout. Retenta até 4 vezes em falha de rede, 429 e
// 5xx, respeitando Retry-After (com teto); 401/403 aborta na hora com
// orientação de conferir as credenciais. Só o status HTTP vai ao erro —
// o corpo da resposta pode ecoar dados da conta e nunca é logado.
async function fetchPage(fetchImpl, url, config, sleep) {
  let lastError = null;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Token': config.token,
          'User-Secret-Key': config.secretKey,
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (error) {
      lastError = new Error('Falha de rede ao listar pedidos na Yampi');
      if (attempt < 4) await sleep(attempt * 2000);
      continue;
    }
    if (response.ok) {
      try {
        return await response.json();
      } catch {
        throw new Error('A Yampi devolveu uma resposta ilegível ao listar pedidos');
      }
    }
    // Só o status vai ao erro/log: o corpo pode ecoar dados da conta.
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'A Yampi recusou as credenciais configuradas neste servidor (HTTP ' +
          `${response.status}). Confira YAMPI_USER_TOKEN/YAMPI_USER_SECRET_KEY no painel.`,
      );
    }
    lastError = new Error(
      `A Yampi respondeu HTTP ${response.status} ao listar pedidos`,
    );
    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      const retryAfter = Number(
        response.headers && response.headers.get
          ? response.headers.get('retry-after')
          : null,
      );
      await sleep(
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 60000)
          : attempt * 5000,
      );
      continue;
    }
    throw lastError;
  }
  throw lastError || new Error('Falha ao listar pedidos na Yampi');
}

/**
 * Gera páginas de recursos. Primário: scroll_id (doc oficial). Defensivo:
 * se a resposta não trouxer scroll_id e a página vier cheia, cai para
 * page=2,3,... até vir página parcial/vazia.
 */
async function* iterateOrderPages(fetchImpl, config, options, sleep) {
  let scrollId = null;
  let page = null;
  for (let count = 0; count < MAX_PAGES; count += 1) {
    const url = buildOrdersUrl(config, options, scrollId, page);
    const body = await fetchPage(fetchImpl, url, config, sleep);
    const data = isRecord(body) ? body.data : undefined;
    if (!Array.isArray(data)) {
      throw new Error('A Yampi devolveu a listagem de pedidos sem a lista "data"');
    }
    if (data.length === 0) return;
    yield data;
    const nextScrollId =
      isRecord(body) && typeof body.scroll_id === 'string' && body.scroll_id
        ? body.scroll_id
        : null;
    if (nextScrollId) {
      if (nextScrollId === scrollId && data.length < PAGE_LIMIT) return;
      scrollId = nextScrollId;
      page = null;
    } else if (data.length >= PAGE_LIMIT) {
      page = (page || 1) + 1;
      scrollId = null;
    } else {
      return;
    }
  }
  throw new Error(`Paginação excedeu ${MAX_PAGES} páginas; abortando por segurança`);
}

/* ------------------------------------------------------------------ */
/* Importação                                                          */
/* ------------------------------------------------------------------ */

// Carrega todos os cupons registrados (ativos ou não: cupom inativo ainda
// atribui venda antiga) num mapa promocodeId -> cupom/profissional/
// representante. É esse mapa que decide a atribuição de cada pedido;
// profissional e cupom precisam estar cadastrados ANTES de importar para
// a venda antiga já nascer atribuída.
async function loadCoupons(prisma) {
  const coupons = await prisma.coupon.findMany({
    select: {
      id: true,
      yampiPromocodeId: true,
      professional: { select: { id: true, representativeId: true } },
    },
  });
  const map = new Map();
  for (const coupon of coupons) {
    map.set(coupon.yampiPromocodeId.toString(), {
      couponId: coupon.id,
      professionalId: coupon.professional.id,
      representativeId: coupon.professional.representativeId,
    });
  }
  return map;
}

// Aplica a decisão no banco: fora de ordem só grava o patch de paidAt (se
// houver); criar/atualizar roda em transação junto com a substituição dos
// itens (apaga e recria) quando a listagem trouxe itens — pedido e itens
// nunca ficam dessincronizados. Itens ausentes (null) preservam os gravados.
async function applyPlan(prisma, parsed, plan) {
  if (plan.action === 'skip-out-of-order') {
    if (plan.data) {
      await prisma.order.update({
        where: { yampiOrderId: parsed.yampiOrderId },
        data: plan.data,
      });
    }
    return;
  }
  await prisma.$transaction(async (tx) => {
    const order =
      plan.action === 'create'
        ? await tx.order.create({
            data: { yampiOrderId: parsed.yampiOrderId, ...plan.data },
          })
        : await tx.order.update({
            where: { yampiOrderId: parsed.yampiOrderId },
            data: plan.data,
          });
    if (parsed.items !== null) {
      await tx.orderItem.deleteMany({ where: { orderId: order.id } });
      if (parsed.items.length > 0) {
        await tx.orderItem.createMany({
          data: parsed.items.map((item) => ({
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
  });
}

/**
 * Núcleo testável: prisma e fetch são injetados. Em dry-run lê existentes e
 * cupons, mas não grava nada.
 */
async function runImport({ prisma, fetchImpl, config, options, sleep, log }) {
  const summary = {
    read: 0,
    created: 0,
    updated: 0,
    attributed: 0,
    withoutCoupon: 0,
    skipped: 0,
    errors: [], // { id: string|null, message }
  };
  const coupons = await loadCoupons(prisma);
  const sinceStart = options.since
    ? parseWallTime(`${options.since} 00:00:00`, config.timezone)
    : null;
  const seen = new Set();

  for await (const pageData of iterateOrderPages(
    fetchImpl,
    config,
    options,
    sleep,
  )) {
    for (const resource of pageData) {
      summary.read += 1;
      let parsed;
      try {
        parsed = parseOrderResource(resource, config.timezone);
      } catch (error) {
        summary.errors.push({
          id:
            isRecord(resource) && resource.id !== undefined
              ? String(resource.id)
              : null,
          message: error instanceof Error ? error.message : String(error),
        });
        continue;
      }
      const idKey = parsed.yampiOrderId.toString();
      if (seen.has(idKey)) {
        summary.skipped += 1;
        continue;
      }
      seen.add(idKey);
      if (sinceStart && parsed.orderedAt < sinceStart) {
        summary.skipped += 1;
        continue;
      }
      try {
        const existing = await prisma.order.findUnique({
          where: { yampiOrderId: parsed.yampiOrderId },
        });
        const plan = planOrderUpsert(existing, parsed, coupons, config.alias);
        if (!options.dryRun) await applyPlan(prisma, parsed, plan);
        if (plan.action === 'create') summary.created += 1;
        else if (plan.action === 'update') summary.updated += 1;
        else summary.skipped += 1;
        if (plan.action !== 'skip-out-of-order') {
          if (plan.attributed) summary.attributed += 1;
          else summary.withoutCoupon += 1;
        }
      } catch (error) {
        summary.errors.push({
          id: idKey,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    log(
      `... ${summary.read} pedido(s) lido(s) até aqui` +
        (options.dryRun ? ' (dry-run, nada gravado)' : ''),
    );
  }
  return summary;
}

// Relatório final para o operador conferir antes de confiar: lidos,
// criados, atualizados, atribuídos, sem cupom, ignorados e erros por ID.
// Em dry-run o cabeçalho deixa explícito que nada foi gravado.
function printSummary(summary, options, log) {
  log('');
  log(
    options.dryRun
      ? 'Importação Yampi (DRY-RUN — nada foi gravado):'
      : 'Importação Yampi concluída:',
  );
  log(`  lidos:        ${summary.read}`);
  log(`  criados:      ${summary.created}`);
  log(`  atualizados:  ${summary.updated}`);
  log(`  atribuídos:   ${summary.attributed} (cupom casou com profissional)`);
  log(`  sem cupom:    ${summary.withoutCoupon} (sem atribuição, visível ao admin)`);
  log(`  ignorados:    ${summary.skipped} (duplicado na listagem, fora do período ou mais antigo que o já gravado)`);
  log(`  erros:        ${summary.errors.length}`);
  for (const error of summary.errors) {
    log(`    - pedido ${error.id || '(sem id)'}: ${error.message}`);
  }
}

// Entrada da CLI: parseia argumentos e ambiente, abre o Prisma, importa
// (ou simula, em dry-run) e imprime o resumo. Se houve erro em algum
// pedido, o código de saída é 1 mesmo com os demais importados, para o
// operador revisar a lista. Sempre desconecta no finally.
async function main(argv = process.argv.slice(2), env = process.env) {
  const options = parseArgs(argv);
  const config = readEnv(env);
  // Require tardio: os testes importam as funções puras sem banco gerado.
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  try {
    console.log(
      `Listando pedidos da loja ${config.alias}` +
        (options.since ? ` desde ${options.since}` : ' (histórico completo)') +
        (options.dryRun ? ' em dry-run...' : '...'),
    );
    const summary = await runImport({
      prisma,
      fetchImpl: fetch,
      config,
      options,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      log: (line) => console.log(line),
    });
    printSummary(summary, options, (line) => console.log(line));
    if (summary.errors.length > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

// Só executa quando chamado direto pela linha de comando; quando os
// testes importam o arquivo, apenas as funções abaixo são expostas.
if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}

// Superfície exportada para os testes (test/import-yampi.spec.ts): parser,
// decisão de upsert, CLI/ambiente, paginação e o núcleo runImport com
// fetch/Prisma injetáveis — é o que permite testar sem rede e sem banco.
module.exports = {
  ImportPayloadError,
  parseYampiDate,
  parseOrderResource,
  planOrderUpsert,
  parseArgs,
  readEnv,
  buildOrdersUrl,
  iterateOrderPages,
  runImport,
  printSummary,
};
