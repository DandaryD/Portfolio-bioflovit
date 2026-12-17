# BioFlovit — Contrato da API

Este documento apenas detalha o contrato de
[`ARQUITETURA.md`](ARQUITETURA.md); ele não cria endpoint novo. O backend foi
instalado e verificado localmente (testes/lint/typecheck/build verdes), mas nunca executado contra banco.
Portanto, os exemplos abaixo são contratuais e fictícios, não respostas
capturadas de uma API no ar.

## Convenções

- Base: `/api/v1`.
- JSON em camelCase; datas em ISO 8601 UTC.
- Dinheiro é string decimal, nunca número de ponto flutuante.
- IDs externos Yampi são strings na API e `BigInt` no banco.
- IDs internos são UUID.
- Access token JWT curto no header `Authorization: Bearer <token>`.
- Refresh token rotativo em cookie `HttpOnly`; o frontend envia credenciais.
- Validação estrita, com rejeição de campos desconhecidos.
- Escopo por papel e propriedade é aplicado no backend, inclusive nas
  consultas. Esconder um botão no frontend não é autorização.

Papéis: `ADMIN`, `REPRESENTATIVE` e `PROFESSIONAL`.

## Paginação

Listas paginadas usam `page` e `pageSize` e respondem:

```json
{
  "data": [],
  "meta": { "page": 1, "pageSize": 20, "total": 0, "totalPages": 0 }
}
```

O frontend usa 20 itens nas listas operacionais e `pageSize=100` nas listas
de seleção; a conferência de código confirmou `@Max(100)` no DTO de
paginação. Veja [`STATUS-VERIFICACAO.md`](STATUS-VERIFICACAO.md).

## Erros

O filtro global do backend responde `{ statusCode, message, error }`
(`message` pode ser lista, nas validações), e o frontend exibe a mensagem
da API como veio. Isso foi conferido por leitura de código; nenhuma resposta
foi capturada de uma API no ar.

Semântica esperada, sem inventar payload capturado:

| Situação | Tratamento contratual |
| --- | --- |
| DTO inválido ou campo desconhecido | Erro de validação, sem vazar credenciais. |
| Sem sessão ou token inválido/expirado | Não autenticado; o frontend tenta um refresh e uma repetição, sem laço. |
| Papel ou propriedade sem acesso | Acesso negado ou recurso fora do escopo, conforme o backend verificar na integração. |
| Unicidade violada | Conflito de cadastro — por exemplo e-mail, registro profissional, código ou ID Yampi do cupom; o filtro mapeia unicidade do Prisma para `409`. Não observado numa API no ar. |
| Webhook sem `YAMPI_WEBHOOK_SECRET` | `503`, segundo `backend/.env.example`; nenhum evento é aceito sem assinatura. |
| `resolve` sem credenciais Yampi | Erro claro; o ID do cupom pode ser informado manualmente. |
| Assinatura HMAC inválida | Evento rejeitado antes do processamento; nenhum pedido é gravado. |

Nunca incluir senha, hash, token, segredo HMAC ou credenciais Yampi em
respostas ou logs.

## Auth e saúde

| Método e rota | Acesso | Contrato |
| --- | --- | --- |
| `GET /health` | Público | `{ "status": "ok", "timestamp": "..." }`; liveness sem consultar o banco. |
| `POST /auth/login` | Público, rate limit mais severo | Corpo `{ email, password }`; resposta `{ accessToken, user }` e cookie de refresh. |
| `POST /auth/refresh` | Cookie de refresh | Rotaciona a sessão; resposta `{ accessToken, user }`. |
| `POST /auth/logout` | Sessão | `204`; revoga o refresh. |
| `GET /auth/me` | Autenticado | Usuário autenticado. |
| `PATCH /auth/password` | Autenticado | `{ currentPassword, newPassword }`; `204`; revoga sessões de refresh. |

Usuário:

```json
{
  "id": "00000000-0000-4000-8000-000000000001",
  "name": "Pessoa Exemplo",
  "email": "pessoa@example.com",
  "role": "REPRESENTATIVE",
  "representativeId": "00000000-0000-4000-8000-000000000002",
  "professionalId": null
}
```

Exemplo de login, com senha apenas ilustrativa:

```json
{ "email": "pessoa@example.com", "password": "<senha-informada-pelo-usuario>" }
```

## Dashboards

| Rota | Papel | Resposta |
| --- | --- | --- |
| `GET /admin/dashboard` | `ADMIN` | `{ professionalsCount, totalSold }` — somente isso. |
| `GET /representative/dashboard` | `REPRESENTATIVE` | `{ professionalsCount, paidOrdersCount, totalSold }`, só do próprio escopo. |
| `GET /professional/dashboard` | `PROFESSIONAL` | `{ paidOrdersCount, totalSold, coupons }`, só do próprio escopo. |

```json
{ "professionalsCount": 12, "totalSold": "3456.78" }
```

Total vendido: pedidos com `paidAt` preenchido e status atual diferente de
`cancelled` e `refused`. Estornos/reembolsos estão fora do MVP.

## Representantes

| Método e rota | Acesso |
| --- | --- |
| `GET /representatives?page&pageSize&search&active` | Admin |
| `POST /representatives` | Admin; `{ name, email, password, whatsapp? }` |
| `GET /representatives/:id` | Admin ou o próprio |
| `PATCH /representatives/:id` | Admin; `{ name?, email?, whatsapp?, active? }` |
| `PATCH /representative/profile` | Representante; `{ name?, whatsapp? }` |

Não há exclusão física no MVP: `active` desativa e preserva histórico.

## Profissionais

| Método e rota | Acesso |
| --- | --- |
| `GET /professionals?page&pageSize&search&active&representativeId` | Admin: todos; representante: somente os próprios |
| `POST /professionals` | Admin ou representante |
| `GET /professionals/:id` | Admin, representante dono ou o próprio |
| `PATCH /professionals/:id` | Admin ou representante dono |
| `PATCH /professional/profile` | Profissional; `{ name?, whatsapp?, specialty? }` |

Criação:

```json
{
  "name": "Profissional Exemplo",
  "email": "profissional@example.com",
  "password": "<senha-inicial>",
  "whatsapp": "+5500000000000",
  "specialty": "Nutrição clínica",
  "professionalType": "NUTRITIONIST",
  "registrationType": "CRN",
  "registrationNumber": "12345",
  "registrationState": "SP",
  "representativeId": "00000000-0000-4000-8000-000000000002",
  "coupon": { "code": "EXEMPLO10", "yampiPromocodeId": "987654321" }
}
```

Regras:

- `representativeId` é obrigatório para admin; para representante, o vínculo
  é forçado para si. Representante não transfere profissional.
- `coupon` é opcional, mas código e ID Yampi andam juntos.
- Tipos profissionais: `PHYSICIAN`, `NUTRITIONIST`, `DENTIST`,
  `PHYSIOTHERAPIST`, `PSYCHOLOGIST`, `NURSE`, `PHARMACIST`, `OTHER`.
- Tipos de registro: `CRM`, `CRN`, `CRO`, `CREFITO`, `CRP`, `COREN`, `CRF`,
  `OTHER`. CRM não é universal.
- `(registrationType, registrationNumber, registrationState)` é único.

Na criação (`POST /professionals` por admin ou representante), a API envia
e-mail de boas-vindas para o próprio e-mail de login do profissional, com
endereço do sistema (`APP_URL`), e-mail de login e a senha provisória
definida no cadastro, orientando a troca no primeiro acesso. O envio usa
SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`,
`MAIL_FROM`); sem configuração ou com falha de envio, o cadastro é mantido
e a resposta traz `welcomeEmail: "sent" | "not_configured" | "failed"`.
A senha provisória nunca é logada nem persistida em texto puro (só
Argon2id). Edição de cadastro não envia e-mail.

A forma aceita por `PATCH /professionals/:id` foi conferida contra o DTO na
revisão de integração: campos cadastrais da criação sem senha/cupom, mais
`active`, e `representativeId` só com efeito para o admin.

## Cupons e Yampi

| Método e rota | Acesso e contrato |
| --- | --- |
| `GET /coupons?page&pageSize&search&active&professionalId` | Escopo do papel |
| `POST /coupons` | `{ professionalId, code, yampiPromocodeId, active? }` |
| `PATCH /coupons/:id` | `{ code?, yampiPromocodeId?, active? }` |
| `POST /yampi/coupons/resolve` | `{ code }` → `{ code, yampiPromocodeId, active }` |
| `POST /webhooks/yampi` | Assinado por HMAC → `{ received: true, duplicate: boolean }` |

O cupom já deve ter sido criado manualmente na Yampi. `resolve` apenas
descobre o ID usando credenciais do servidor, se configuradas; o BioFlovit não
cria cupom na Yampi. Ao criar ou corrigir um cupom, pedidos sem atribuição com
o mesmo `promocode_id` são atribuídos na mesma operação.

Detalhes e pendências reais: [`YAMPI.md`](YAMPI.md).

## Pedidos

| Método e rota | Acesso |
| --- | --- |
| `GET /orders?page&pageSize&search&status&professionalId&representativeId&paidOnly&dateFrom&dateTo` | Escopo do papel aplicado no banco |
| `GET /orders/:id` | Escopo do papel aplicado no banco |

Pedido sem cupom conhecido é visível ao admin e não é atribuído por chute.
Profissional vê somente pedidos atribuídos a si; representante, somente os dos
próprios profissionais.

Exemplo contratual resumido de pedido:

```json
{
  "id": "00000000-0000-4000-8000-000000000003",
  "yampiOrderId": "123456789",
  "yampiOrderNumber": "1001",
  "statusAlias": "paid",
  "statusName": null,
  "couponCode": "EXEMPLO10",
  "professionalId": "00000000-0000-4000-8000-000000000004",
  "professionalName": "Profissional Exemplo",
  "representativeId": "00000000-0000-4000-8000-000000000002",
  "representativeName": "Pessoa Exemplo",
  "valueTotal": "199.90",
  "valueProducts": "199.90",
  "valueShipment": "0.00",
  "valueDiscount": "0.00",
  "paidAt": "2026-12-12T15:00:00.000Z",
  "orderedAt": "2026-12-12T14:50:00.000Z",
  "items": [
    { "id": "item-exemplo", "title": "Produto Exemplo", "sku": "SKU-1", "quantity": 1, "unitPrice": "199.90" }
  ],
  "createdAt": "2026-12-12T15:00:01.000Z",
  "updatedAt": "2026-12-12T15:00:01.000Z"
}
```

`statusAlias` acima é apenas exemplo de forma; o contrato só fixa
`cancelled` e `refused` como aliases relevantes à regra do total. Não
inventar uma enumeração completa de status da Yampi antes da homologação.

## Solicitações do profissional

Amostra de produto e bolsa para congresso/evento, pedidas pelo profissional
no painel dele. Decisão do Sudo (2026-12-16): **somente o admin** lista e
revisa; representante não tem acesso a nenhum endpoint de solicitações
(403), mesmo dos profissionais dele.

| Método e rota | Acesso e contrato |
| --- | --- |
| `POST /requests` | Só profissional. Amostra: `{ type: "SAMPLE", productName, quantity, notes? }`. Bolsa: `{ type: "CONGRESS", eventName, eventDate: "AAAA-MM-DD", eventLocation?, requestedAmountCents, justification? }` |
| `GET /requests?page&pageSize&search&type&status` | Admin vê todas; profissional, só as próprias |
| `PATCH /requests/:id/review` | Só admin. `{ status: "APPROVED" \| "REJECTED" \| "FULFILLED", reviewNote? }` |

- `requestedAmountCents` é inteiro em centavos, maior que zero; dinheiro
  nunca viaja como float. `quantity` é inteiro >= 1.
- Transições válidas: `PENDING -> APPROVED`, `PENDING -> REJECTED`,
  `APPROVED -> FULFILLED`. Qualquer outra retorna erro claro.
- `representativeId` da solicitação é o snapshot do vínculo do profissional
  no momento do pedido, para o admin saber a carteira de origem.
- A revisão grava `reviewNote`, `reviewedById` e `reviewedAt`.
- Migration `20261216211500_professional_requests` criada e **não aplicada**;
  aplicar e implantar exigem autorização do Sudo.

## Formas serializadas

```ts
Representative = {
  id, userId, name, email, whatsapp: string | null, active,
  professionalsCount, createdAt, updatedAt
}

Professional = {
  id, userId, representativeId, representativeName, name, email, whatsapp,
  specialty, professionalType, registrationType, registrationNumber,
  registrationState, active, coupons: Coupon[], createdAt, updatedAt
}

Coupon = {
  id, professionalId, professionalName, code, yampiPromocodeId: string,
  active, createdAt, updatedAt
}

ProfessionalRequest = {
  id, professionalId, professionalName, representativeId,
  representativeName, type: "SAMPLE" | "CONGRESS",
  status: "PENDING" | "APPROVED" | "REJECTED" | "FULFILLED",
  productName, quantity, notes, eventName, eventDate: "AAAA-MM-DD" | null,
  eventLocation, requestedAmountCents: number | null, justification,
  reviewNote, reviewedById, reviewedByName, reviewedAt,
  createdAt, updatedAt
}

Order = {
  id, yampiOrderId: string, yampiOrderNumber: string, statusAlias,
  statusName: string | null, couponCode: string | null,
  professionalId: string | null, professionalName: string | null,
  representativeId: string | null, representativeName: string | null,
  valueTotal: string, valueProducts: string, valueShipment: string,
  valueDiscount: string, paidAt: string | null, orderedAt: string,
  items: { id, title, sku, quantity, unitPrice: string }[],
  createdAt, updatedAt
}
```

## O que ainda não foi provado

Nenhuma rota foi chamada contra uma API real nesta etapa. Continuam pendentes:
banco autorizado, API conectada, CORS/cookie reais, códigos/corpos de erro
observados em execução, Yampi real e ponta a ponta.
