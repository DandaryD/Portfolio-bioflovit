/**
 * Testes do importador de vendas antigas da Yampi
 * (backend/scripts/import-yampi-orders.js). Sem rede e sem banco: fetch e
 * Prisma são mocks em memória.
 *
 * Papel no sistema: o importador traz o histórico de pedidos já vendidos na
 * Yampi (antes do webhook existir) e precisa obedecer às MESMAS regras do
 * webhook — atribuição por promocode_id, idempotência, sem regressão de
 * estado, paidAt preservado e minimização de dados do comprador. Como o
 * script é JS puro CommonJS (roda solto no servidor, sem build), ele é
 * carregado via require dinâmico para não arrastá-lo ao typecheck; estes
 * testes travam o comportamento dos dois lados (script e API).
 */
import { createRequire } from 'module';
import { orderPayload } from './fixtures';

/**
 * Testes do importador de vendas antigas (scripts/import-yampi-orders.js).
 * Sem rede e sem banco: fetch e Prisma são mocks em memória. O script é JS
 * puro CommonJS; o require dinâmico evita arrastá-lo para o typecheck.
 */
const requireScript = createRequire(__filename);
const importer = requireScript('../scripts/import-yampi-orders.js') as {
  parseOrderResource: (r: unknown, tz?: string) => Record<string, unknown>;
  planOrderUpsert: (
    existing: unknown,
    parsed: unknown,
    coupons: Map<string, unknown>,
    alias: string,
  ) => { action: string; data: Record<string, unknown> | null; attributed: boolean };
  parseArgs: (argv: string[]) => { dryRun: boolean; since: string | null };
  readEnv: (env: Record<string, string>) => Record<string, string>;
  runImport: (deps: Record<string, unknown>) => Promise<{
    read: number;
    created: number;
    updated: number;
    attributed: number;
    withoutCoupon: number;
    skipped: number;
    errors: { id: string | null; message: string }[];
  }>;
};

// Recurso de pedido da listagem (sem envelope de evento), a partir da
// fixture do webhook, com sobrescritas pontuais por cenário.
function resource(overrides: Record<string, unknown> = {}) {
  const payload = orderPayload({ resource: overrides });
  return payload.resource as Record<string, unknown>;
}

// Transação paga fictícia: é dela que nasce o paidAt na importação (na
// listagem não existe evento order.paid).
const paidTransaction = {
  data: [
    {
      status: 'paid',
      created_at: {
        date: '2025-01-01 12:30:00.000000',
        timezone_type: 3,
        timezone: 'America/Sao_Paulo',
      },
      updated_at: {
        date: '2025-01-01 12:31:00.000000',
        timezone_type: 3,
        timezone: 'America/Sao_Paulo',
      },
    },
  ],
};

// Parser do importador: mesma extração do webhook (IDs BigInt, valores
// decimais em string, datas do fuso da loja para UTC, itens), paidAt vindo
// da transação `paid` e nenhum dado do comprador no objeto parseado.
// Aceita as variações de formato da listagem (items como lista direta,
// transactions.data como objeto único, título ausente virando
// "Produto sem título", preço em string arredondado sem float).
// promocode_id ausente é undefined (sem informação), null é sem cupom, e o
// include promocode.data.id resolve quando o campo direto falta.
// Recurso sem id/status/valor é rejeitado com erro claro por campo.
describe('parser do importador Yampi', () => {
  it('extrai pedido, cupom, itens e valores igual ao webhook', () => {
    const parsed = importer.parseOrderResource(resource());
    expect(parsed['yampiOrderId']).toBe(1000001n);
    expect(parsed['promocodeId']).toBe(555n);
    expect(parsed['statusAlias']).toBe('waiting_payment');
    expect(parsed['valueTotal']).toBe('199.90');
    expect(parsed['paidAt']).toBeNull();
    expect((parsed['orderedAt'] as Date).toISOString()).toBe(
      '2025-01-01T15:00:00.000Z',
    );
    expect(parsed['items']).toEqual([
      {
        yampiItemId: 111n,
        title: 'Produto Exemplo',
        sku: 'SKU123',
        quantity: 2,
        unitPrice: '90.00',
      },
    ]);
  });

  it('paidAt nasce da transação paid e dados do comprador não vazam', () => {
    const parsed = importer.parseOrderResource(
      resource({ transactions: paidTransaction }),
    );
    expect((parsed['paidAt'] as Date).toISOString()).toBe(
      '2025-01-01T15:31:00.000Z',
    );
    const serialized = JSON.stringify(parsed, (_k, v: unknown) =>
      typeof v === 'bigint' ? v.toString() : v,
    );
    expect(serialized).not.toContain('Cliente Exemplo');
    expect(serialized).not.toContain('00000000000');
    expect(serialized).not.toContain('Rua Exemplo');
  });

  it('aceita items como lista direta e transactions.data como objeto', () => {
    const parsed = importer.parseOrderResource(
      resource({
        items: [{ id: 7, item_sku: 'X1', quantity: 1, price: '10.005' }],
        transactions: { data: paidTransaction.data[0] },
      }),
    );
    expect(parsed['items']).toEqual([
      { yampiItemId: 7n, title: 'Produto sem título', sku: 'X1', quantity: 1, unitPrice: '10.01' },
    ]);
    expect(parsed['paidAt']).not.toBeNull();
  });

  it('promocode_id ausente é undefined; null é sem cupom; include promocode resolve', () => {
    const without = resource();
    delete without['promocode_id'];
    expect(importer.parseOrderResource(without)['promocodeId']).toBeUndefined();
    expect(
      importer.parseOrderResource(resource({ promocode_id: null }))['promocodeId'],
    ).toBeNull();
    const viaInclude = resource({ promocode: { data: { id: 777 } } });
    delete viaInclude['promocode_id'];
    expect(importer.parseOrderResource(viaInclude)['promocodeId']).toBe(777n);
  });

  it('rejeita recurso sem id, status ou valor com erro claro', () => {
    expect(() => importer.parseOrderResource(resource({ id: null }))).toThrow(/id/);
    expect(() => importer.parseOrderResource(resource({ status: null }))).toThrow(
      /status/,
    );
    expect(() =>
      importer.parseOrderResource(resource({ value_total: undefined })),
    ).toThrow(/value_total/);
  });
});

// Decisão de upsert (função pura): dado o pedido existente (ou null) e o
// mapa de cupons por promocode_id, decide criar/atualizar/ignorar.
// - Cria atribuído quando o cupom casa; cupom desconhecido entra sem
//   atribuição, mas guardando o promocode_id para atribuição tardia.
// - Cópia mais antiga que o já gravado não regride o estado
//   (skip-out-of-order), mas ainda registra um paidAt que faltava.
// - paidAt gravado nunca é apagado e a atribuição histórica (cupom da
//   época) é preservada mesmo se o cadastro atual apontar outro dono.
describe('decisão de upsert do importador', () => {
  const coupons = new Map([
    [
      '555',
      { couponId: 'c1', professionalId: 'p1', representativeId: 'r1' },
    ],
  ]);

  it('cria atribuído quando o cupom casa; sem cupom conhecido, sem atribuição', () => {
    const parsed = importer.parseOrderResource(resource());
    const plan = importer.planOrderUpsert(null, parsed, coupons, 'loja');
    expect(plan.action).toBe('create');
    expect(plan.attributed).toBe(true);
    expect(plan.data?.['couponId']).toBe('c1');

    const unknown = importer.parseOrderResource(resource({ promocode_id: 999 }));
    const plan2 = importer.planOrderUpsert(null, unknown, coupons, 'loja');
    expect(plan2.attributed).toBe(false);
    expect(plan2.data?.['couponId']).toBeNull();
    expect(plan2.data?.['promocodeId']).toBe(999n);
  });

  it('não regride estado mais novo, mas registra paidAt que faltava', () => {
    const existing = {
      couponId: 'c1',
      professionalId: 'p1',
      representativeId: 'r1',
      promocodeId: 555n,
      merchantId: 123n,
      merchantAlias: 'loja',
      paidAt: null,
      lastSourceUpdateAt: new Date('2025-02-01T00:00:00Z'),
    };
    const parsed = importer.parseOrderResource(
      resource({ transactions: paidTransaction }),
    );
    const plan = importer.planOrderUpsert(existing, parsed, coupons, 'loja');
    expect(plan.action).toBe('skip-out-of-order');
    expect((plan.data?.['paidAt'] as Date).toISOString()).toBe(
      '2025-01-01T15:31:00.000Z',
    );
  });

  it('paidAt gravado nunca é apagado e atribuição histórica é preservada', () => {
    const paidAt = new Date('2025-01-01T15:31:00Z');
    const existing = {
      couponId: 'c-antigo',
      professionalId: 'p-antigo',
      representativeId: 'r-antigo',
      promocodeId: 555n,
      merchantId: 123n,
      merchantAlias: 'loja',
      paidAt,
      lastSourceUpdateAt: new Date('2025-01-01T16:00:00Z'),
    };
    const parsed = importer.parseOrderResource(
      resource({
        status: { data: { alias: 'delivered', name: 'Entregue' } },
        updated_at: {
          date: '2025-01-03 10:00:00.000000',
          timezone_type: 3,
          timezone: 'America/Sao_Paulo',
        },
      }),
    );
    const plan = importer.planOrderUpsert(existing, parsed, coupons, 'loja');
    expect(plan.action).toBe('update');
    expect(plan.data?.['paidAt']).toBe(paidAt);
    expect(plan.data?.['couponId']).toBe('c-antigo');
    expect(plan.data?.['statusAlias']).toBe('delivered');
  });
});

// CLI e ambiente: só aceita --dry-run e --since=YYYY-MM-DD (data real);
// qualquer outro argumento é erro, para ninguém importar com opção errada
// achando que foi dry-run. Exige YAMPI_ALIAS, YAMPI_USER_TOKEN,
// YAMPI_USER_SECRET_KEY e DATABASE_URL (nomes citados no erro, valores
// nunca ecoados) e aplica os padrões de URL da API e fuso da loja.
describe('argumentos e ambiente do importador', () => {
  it('parseia --dry-run e --since; rejeita o resto', () => {
    expect(importer.parseArgs(['--dry-run', '--since=2025-01-01'])).toEqual({
      dryRun: true,
      since: '2025-01-01',
    });
    expect(() => importer.parseArgs(['--since=01/01/2025'])).toThrow(/YYYY-MM-DD/);
    expect(() => importer.parseArgs(['--force'])).toThrow(/desconhecido/);
  });

  it('exige credenciais e DATABASE_URL sem ecoar valores', () => {
    expect(() => importer.readEnv({})).toThrow(/YAMPI_ALIAS/);
    const config = importer.readEnv({
      YAMPI_ALIAS: 'loja',
      YAMPI_USER_TOKEN: 't',
      YAMPI_USER_SECRET_KEY: 's',
      DATABASE_URL: 'mysql://x',
    });
    expect(config['baseUrl']).toBe('https://api.dooki.com.br/v2');
    expect(config['timezone']).toBe('America/Sao_Paulo');
  });
});

// Execução completa com fetch/Prisma falsos:
// - Dry-run pagina por scroll_id até a página vazia, respeita --since na
//   URL, conta lidos/criados/atribuídos/sem cupom, isola o erro do pedido
//   quebrado (contado por ID, sem abortar os demais), NÃO grava nada e não
//   pede customer/shipping_address à Yampi (minimização desde a origem).
// - Sem dry-run, grava pedido e itens de verdade; credencial recusada pela
//   Yampi (401) aborta com erro claro em vez de importar pela metade.
describe('runImport com fetch e Prisma mockados', () => {
  function fakePrisma(existing: Record<string, unknown> | null = null) {
    const calls = { create: 0, update: 0, deleteItems: 0, createItems: 0 };
    const prisma = {
      coupon: {
        findMany: async () => [
          {
            id: 'c1',
            yampiPromocodeId: 555n,
            professional: { id: 'p1', representativeId: 'r1' },
          },
        ],
      },
      order: {
        findUnique: async () => existing,
        create: async () => {
          calls.create += 1;
          return { id: 'o1' };
        },
        update: async () => {
          calls.update += 1;
          return { id: 'o1' };
        },
      },
      orderItem: {
        deleteMany: async () => {
          calls.deleteItems += 1;
        },
        createMany: async () => {
          calls.createItems += 1;
        },
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    };
    return { prisma, calls };
  }

  const config = {
    alias: 'loja',
    token: 'token-de-teste',
    secretKey: 'segredo-de-teste',
    baseUrl: 'https://api.dooki.com.br/v2',
    timezone: 'America/Sao_Paulo',
  };

  it('dry-run pagina por scroll_id, conta e não grava nada', async () => {
    const pages = [
      {
        scroll_id: 'abc',
        data: [resource(), resource({ id: 1000002, promocode_id: null })],
      },
      { scroll_id: 'abc', data: [resource({ id: 'quebrado' })] },
      { scroll_id: 'abc', data: [] },
    ];
    const urls: string[] = [];
    const fetchImpl = async (url: URL) => {
      urls.push(url.toString());
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => pages.shift(),
      };
    };
    const { prisma, calls } = fakePrisma();
    const summary = await importer.runImport({
      prisma,
      fetchImpl,
      config,
      options: { dryRun: true, since: '2025-01-01' },
      sleep: async () => undefined,
      log: () => undefined,
    });
    expect(summary.read).toBe(3);
    expect(summary.created).toBe(2);
    expect(summary.attributed).toBe(1);
    expect(summary.withoutCoupon).toBe(1);
    expect(summary.errors).toHaveLength(1);
    expect(summary.errors[0]?.id).toBe('quebrado');
    expect(calls).toEqual({ create: 0, update: 0, deleteItems: 0, createItems: 0 });
    expect(urls[0]).toContain('/loja/orders');
    expect(urls[0]).toContain('scroll=true');
    expect(urls[0]).toContain('date=created_at%3A2025-01-01');
    expect(urls[1]).toContain('scroll_id=abc');
    expect(urls.join(' ')).not.toContain('customer');
  });

  it('grava de verdade quando não é dry-run e credencial recusada aborta', async () => {
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({ data: [resource({ transactions: paidTransaction })] }),
    });
    const { prisma, calls } = fakePrisma();
    const summary = await importer.runImport({
      prisma,
      fetchImpl,
      config,
      options: { dryRun: false, since: null },
      sleep: async () => undefined,
      log: () => undefined,
    });
    expect(summary.created).toBe(1);
    expect(calls.create).toBe(1);
    expect(calls.createItems).toBe(1);

    const denied = async () => ({
      ok: false,
      status: 401,
      headers: { get: () => null },
      json: async () => ({}),
    });
    await expect(
      importer.runImport({
        prisma,
        fetchImpl: denied,
        config,
        options: { dryRun: true, since: null },
        sleep: async () => undefined,
        log: () => undefined,
      }),
    ).rejects.toThrow(/recusou as credenciais/);
  });
});
