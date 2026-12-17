# BioFlovit — Integração Yampi

A Yampi continua responsável por checkout e pagamento. O BioFlovit recebe
eventos de pedido, identifica o cupom e atribui a venda ao profissional e ao
representante.

> **Nenhuma integração real foi testada.** Não houve credencial real, chamada
> à loja, webhook real ou pedido real nesta etapa. O desenho vem da
> documentação oficial registrada em [`ARQUITETURA.md`](ARQUITETURA.md); o
> backend foi verificado só com testes isolados e payloads fictícios.

Fontes oficiais já registradas na arquitetura:

- https://docs.yampi.com.br/api-reference/introduction-webhook
- https://docs.yampi.com.br/api-reference/promocoes/cupons/listar-cupons.md
- https://docs.yampi.com.br/apps/criacao-e-configuracao/seguranca

## Por que o ID do cupom importa

No payload oficial de pedido, o cupom aparece como
`resource.promocode_id`, não necessariamente como código textual. Atribuir só
pelo texto seria frágil e potencialmente inoperante. Por isso o cadastro local
guarda os dois:

- `code` normalizado, para operação humana;
- `yampiPromocodeId`, único, para casar o webhook.

IDs Yampi são `BigInt` no banco e strings na API.

## Fluxo manual de cupons

1. Admin ou representante cria o cupom **manualmente na Yampi**.
2. No BioFlovit, registra código + `yampiPromocodeId` para o profissional —
   no cadastro inicial opcional ou em `POST /api/v1/coupons`.
3. Se as credenciais da API Yampi estiverem configuradas no servidor, pode
   usar `POST /api/v1/yampi/coupons/resolve` com `{ "code": "..." }` para
   descobrir `{ code, yampiPromocodeId, active }`.
4. Sem credenciais, `resolve` responde erro claro e o ID é digitado à mão.

O BioFlovit **não cria** cupons na Yampi neste MVP. `resolve` usa a consulta
oficial de cupons por código
(`GET /v2/{alias}/pricing/promocodes?code=...`) apenas para obter `id` e
`code` de um cupom existente.

Variáveis do servidor: `YAMPI_API_BASE_URL` (exemplo
`https://api.dooki.com.br/v2`), `YAMPI_ALIAS`, `YAMPI_USER_TOKEN` e
`YAMPI_USER_SECRET_KEY`. Alias, token e segredo são opcionais em conjunto:
ou os três, ou nenhum. Nunca expor essas credenciais no frontend.

## Configuração futura do webhook

Somente em homologação autorizada:

1. Publicar a API em HTTPS, com banco autorizado e segredos fora do
   repositório.
2. Definir `YAMPI_WEBHOOK_SECRET` no servidor. Sem ela, segundo
   `backend/.env.example`, `POST /webhooks/yampi` responde `503` e nenhum
   evento é aceito sem assinatura.
3. Configurar na Yampi o destino
   `https://<dominio-da-api>/api/v1/webhooks/yampi` para os eventos de pedido
   necessários.
4. Confirmar na conta real quais eventos estão disponíveis e o formato atual,
   sem presumir que a documentação e a loja coincidem em tudo.
5. Ajustar `YAMPI_TIMEZONE` se a loja enviar data sem timezone; o exemplo é
   `America/Sao_Paulo`.
6. Manter limite de corpo do webhook (`WEBHOOK_BODY_LIMIT_BYTES`) compatível
   com payloads reais observados, sem abrir limite ilimitado.

## Assinatura HMAC

Webhooks Yampi são assinados no header `X-Yampi-Hmac-SHA256`: HMAC-SHA256 do
corpo bruto, codificado em Base64.

Regras do desenho:

- validar sobre os **bytes brutos**, antes de reserializar JSON;
- comparar em tempo constante;
- assinatura inválida é rejeitada antes do processamento e não grava pedido;
- segredo somente por variável de ambiente, nunca em log, código ou resposta.

Isso ainda precisa ser provado com um evento real assinado pela Yampi.

## Eventos e processamento

Eventos de pedido documentados: `order.created`, `order.updated`,
`order.paid` e `order.status.updated`. O envelope oficial traz `event`,
`time`, `merchant` e `resource`.

Fluxo desenhado:

1. Validar HMAC e deduplicar pelo hash do corpo.
2. Aceitar somente eventos de pedido conhecidos e extrair campos mínimos.
3. Criar/atualizar o pedido por `yampiOrderId`, sem regredir em eventos fora
   de ordem.
4. Registrar `paidAt` em `order.paid` ou quando uma transação está `paid`;
   não apagar `paidAt` em envio/entrega.
5. Localizar o cupom por `promocode_id` e gravar cupom, profissional e
   representante como atribuição.
6. Calcular totais dos pedidos pagos, nunca de contador solto.

Resposta contratual: `{ "received": true, "duplicate": false }`, com
`duplicate: true` para reentrega já conhecida.

Total vendido inclui pedido com `paidAt` e status atual diferente de
`cancelled` e `refused`. Estornos/reembolsos estão fora do MVP.

## Idempotência e reatribuição

- `WebhookEvent` guarda hash do corpo para reconhecer reentrega.
- `Order.yampiOrderId` é único: o mesmo pedido não vira duas vendas.
- Eventos fora de ordem não fazem o estado regredir.
- Pedido sem cupom conhecido fica visível ao admin, sem atribuição por chute.
- Ao criar ou corrigir um cupom, pedidos ainda sem atribuição com o mesmo
  `promocode_id` são atribuídos na mesma operação. Isso cobre webhook que
  chegou antes do registro manual.

Correção de cupom já atribuído a pedidos antigos deve ser tratada com cuidado
na homologação: o contrato fixa a atribuição dos pendentes, não uma política
ampla de reescrever histórico. Não inventar essa política sem decisão do
usuário.

## Minimização de dados

Para atribuir venda, o BioFlovit não precisa de CPF, endereço, telefone, token
de cliente ou payload bruto do comprador. Esses dados não devem ser
persistidos nem logados. O payload minimizado contém somente pedido, itens,
status e cupom necessários à auditoria.

## Importador de vendas antigas

`backend/scripts/import-yampi-orders.js` (JS puro CommonJS, sem ts-node)
importa o histórico de pedidos da loja para o BioFlovit. Foi construído
porque o webhook só traz evento novo: venda feita antes da integração só
entra por importação. Uso na raiz do app no servidor, com as variáveis no
arquivo de ambiente do painel:

```bash
# 1) SEMPRE dry-run primeiro: lê Yampi e banco, relata, não grava nada
node --env-file=config/.env scripts/import-yampi-orders.js --dry-run

# 2) Importação de verdade (histórico completo ou a partir de uma data)
node --env-file=config/.env scripts/import-yampi-orders.js
node --env-file=config/.env scripts/import-yampi-orders.js --since=2025-01-01
```

Pré-requisitos: `YAMPI_ALIAS`, `YAMPI_USER_TOKEN`, `YAMPI_USER_SECRET_KEY` e
`DATABASE_URL` no ambiente (faltando qualquer uma, o script para com erro
claro antes de qualquer chamada ou gravação; valores nunca são logados).
Para as vendas antigas já nascerem atribuídas, cadastre antes os
profissionais e registre os cupons deles (com `yampiPromocodeId` resolvido
pelo `resolve`); pedido cujo cupom ainda não está registrado entra sem
atribuição, com o `promocode_id` guardado, e o registro tardio do cupom
atribui depois — mesma regra do webhook.

Comportamento:

- Lista `GET /{alias}/orders` com `include=items,status,transactions,promocode`
  (nunca `customer`/`shipping_address`), `limit=100` e paginação por
  `scroll_id`; `--since` vira o filtro oficial
  `date=created_at:INICIO|HOJE` e também é conferido no cliente.
- Upsert idempotente por `yampiOrderId`, com as mesmas regras do webhook:
  estado nunca regride (relógio = `updated_at` do recurso), `paidAt` nasce
  só de transação `paid` e nunca é apagado, atribuição por
  `promocode_id` → cupom → profissional/representante (cupom inativo também
  atribui; atribuição já gravada com o mesmo cupom não é reescrita).
  Rodar de novo não duplica nem muda total.
- Minimização igual à do webhook: CPF, endereço, telefone, token e payload
  bruto do comprador nunca são persistidos nem logados.
- Erro num pedido não aborta os demais: é contado e listado por ID no
  resumo final (lidos, criados, atualizados, atribuídos, sem cupom,
  ignorados, erros). Exit code diferente de zero se houve erro.
- 401/403 aborta na hora (credencial recusada); 429/5xx e falha de rede têm
  retry limitado com espera.

Fontes oficiais (consultadas em 2026-12-16):
<https://docs.yampi.com.br/api-reference/pedidos/pedido/listar-pedidos.md>,
<https://docs.yampi.com.br/api-reference/pagination/introduction.md> e
<https://docs.yampi.com.br/auth/auth-user-token.md>.

Limites e incertezas — a API real ainda não foi homologada:

- A doc de listagem descreve `transactions.data` como objeto, enquanto o
  webhook traz lista; o importador aceita os dois. `items` também é aceito
  como lista direta ou `{ data: [...] }`.
- Não está confirmado se `promocode_id` vem sempre no recurso da listagem
  sem include; por isso o script pede `include=promocode` e usa
  `promocode.data.id` como reserva. Confirmar no dry-run real: se muitos
  pedidos com cupom caírem em "sem cupom", investigar antes de importar.
- Validade do `scroll_id`, rate limit real da loja e comportamento do
  filtro `date` com histórico longo só se confirmam na loja real. Se o
  `scroll_id` não vier, o script cai para paginação `page=` defensiva.
- Pedido antigo cancelado/recusado entra com `paidAt` se houve transação
  paga, mas fica fora do total vendido pela regra existente
  (`paidAt` + status diferente de `cancelled`/`refused`). Estorno continua
  fora do MVP.
- O parsing/upsert é réplica fiel em JS das regras TypeScript do webhook
  (duplicação consciente, documentada no cabeçalho do script); mudança de
  regra lá exige mudança aqui.

## Checklist de homologação real — pendente

- [ ] Autorização explícita para instalar e verificar o backend localmente.
- [ ] Banco de homologação autorizado; nenhuma estreia em produção.
- [ ] Credenciais Yampi e segredo de webhook fornecidos fora do repositório.
- [ ] Cupom manual de teste criado na Yampi e ID conferido à mão.
- [ ] `resolve` testado com código existente, inexistente e sem credenciais.
- [ ] Webhook HTTPS configurado e HMAC real aceito; assinatura adulterada
      rejeitada sem gravar pedido.
- [ ] `order.created`, atualização, pagamento e mudança de status observados
      nos formatos reais da loja.
- [ ] Reentrega do mesmo evento sem duplicar pedido ou total.
- [ ] Evento fora de ordem sem regressão de estado nem perda de `paidAt`.
- [ ] Pedido antes do cadastro do cupom, depois atribuído ao registrar o cupom.
- [ ] Pedido sem cupom visível só ao admin, sem atribuição.
- [ ] Cancelado/recusado fora do total; envio/entrega mantendo pedido pago.
- [ ] Valores, itens, desconto, frete e IDs grandes conferidos sem perda de
      precisão.
- [ ] Payload persistido auditado: sem dados pessoais desnecessários.
- [ ] CORS/cookie e ponta a ponta nos domínios reais.
- [ ] Resultados reais registrados em
      [`STATUS-VERIFICACAO.md`](STATUS-VERIFICACAO.md), incluindo falhas.
