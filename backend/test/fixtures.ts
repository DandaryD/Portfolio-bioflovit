/**
 * Fixture compartilhada: payload de webhook de pedido da Yampi, fictício.
 *
 * Papel no sistema: reproduz o formato real do envelope da Yampi
 * ({ event, time, merchant, resource }) para os testes de parser, webhook e
 * importador, sem rede e sem dados reais. Todos os valores são inventados
 * (IDs, valores, datas e, de propósito, dados de comprador fictícios como
 * nome/e-mail/CPF/telefone/endereço/token): é justamente a presença deles
 * aqui que permite aos testes provarem a minimização — nenhum dado do
 * comprador pode sobreviver ao parser nem ser persistido (LGPD).
 *
 * Uso: orderPayload() devolve o pedido "aguardando pagamento" padrão;
 * `overrides` sobrescreve campos do envelope (ex.: event) e
 * `overrides.resource` sobrescreve campos do pedido (ex.: promocode_id,
 * status, transactions), mantendo o restante intacto.
 */
export function orderPayload(overrides: Record<string, unknown> = {}) {
  const resource: Record<string, unknown> = {
    id: 1000001,
    merchant_id: 123,
    customer_id: 987654,
    status_id: 3,
    promocode_id: 555,
    number: 123456789012,
    value_total: 199.9,
    value_products: 180,
    value_shipment: 19.9,
    value_discount: 10,
    created_at: {
      date: '2025-01-01 12:00:00.000000',
      timezone_type: 3,
      timezone: 'America/Sao_Paulo',
    },
    updated_at: {
      date: '2025-01-01 13:00:00.000000',
      timezone_type: 3,
      timezone: 'America/Sao_Paulo',
    },
    status: { data: { id: 3, alias: 'waiting_payment', name: 'Aguardando pagamento' } },
    customer: {
      data: {
        name: 'Cliente Exemplo',
        email: 'cliente@exemplo.com',
        cpf: '00000000000',
        phone: { full_number: '5500000000000' },
        token: 'token-secreto-do-cliente',
      },
    },
    shipping_address: { data: { street: 'Rua Exemplo', zipcode: '00000000' } },
    items: {
      data: [
        {
          id: 111,
          item_sku: 'SKU123',
          quantity: 2,
          price: 90,
          sku: { data: { title: 'Produto Exemplo', sku: 'SKU123' } },
        },
      ],
    },
    transactions: { data: [] },
  };
  // Separa as sobrescritas do envelope das do recurso: cada teste altera só
  // o que quer exercitar e o resto do payload continua no formato oficial.
  const { resource: resourceOverrides, ...envelope } = overrides;
  return {
    event: 'order.created',
    time: '2025-01-01 13:00:00',
    merchant: { id: 123, alias: 'lojaexemplo' },
    ...envelope,
    resource: {
      ...resource,
      ...(resourceOverrides as Record<string, unknown> | undefined),
    },
  };
}

