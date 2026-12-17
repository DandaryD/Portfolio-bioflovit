# BioFlovit — Arquitetura da reconstrução

Documento de decisão da implementação nova, escrita do zero. Ele é o contrato
entre backend, frontend, banco de dados e integração Yampi.

## 1. Fatos, limites e decisões

### Fatos verificados em 2026-12-12

- Não havia um projeto BioFlovit anterior nesta máquina. Portanto, nenhuma
  regra foi copiada de código antigo; o escopo fornecido nesta ordem de
  execução é a fonte de verdade do MVP.
- A documentação oficial da Yampi descreve webhooks de pedido com `event`,
  `time`, `merchant` e `resource`; os eventos de pedido documentados incluem
  `order.created`, `order.updated`, `order.paid` e `order.status.updated`.
- No payload oficial de pedido, o cupom aparece como `resource.promocode_id`,
  não necessariamente como código textual. Logo, atribuir venda somente pelo
  texto do cupom seria uma arquitetura frágil e potencialmente inoperante.
- A API oficial da Yampi permite consultar cupons em
  `GET /v2/{alias}/pricing/promocodes?code=...`, retornando `id` e `code`.
- Webhooks Yampi são assinados no header `X-Yampi-Hmac-SHA256`: HMAC-SHA256
  do corpo bruto, codificado em Base64.

Fontes oficiais:

- https://docs.yampi.com.br/api-reference/introduction-webhook
- https://docs.yampi.com.br/api-reference/promocoes/cupons/listar-cupons.md
- https://docs.yampi.com.br/apps/criacao-e-configuracao/seguranca

### Restrição operacional vigente

O MySQL/MariaDB de produção da Hostinger **não** é acessado nesta etapa.
Não executar migration, `db push`, consulta Prisma, seed, inicialização da API
conectada ao banco ou teste dependente do banco de produção. Schema, SQL de
migration e scripts são preparados para uma etapa posterior autorizada.

### Fora do MVP

Pacientes autenticados, painel de pacientes, comissões, repasses,
telemedicina, agendamentos, chat, prontuários, planos recorrentes automáticos,
estornos e reembolsos. Checkout e pagamento continuam na Yampi.

## 2. Arquitetura

```text
Navegador
   │
   │ HTTPS / JSON / Bearer JWT curto + refresh cookie HttpOnly
   ▼
Frontend Next.js (App Router)
   │  React + TypeScript + Tailwind + componentes shadcn/ui
   │  React Hook Form + Zod + TanStack Query
   ▼
Backend NestJS (monólito modular, API REST /api/v1)
   ├── Auth e sessões
   ├── Representantes
   ├── Profissionais
   ├── Cupons
   ├── Pedidos e dashboards
   ├── Yampi (consulta de cupom + webhook assinado)
   └── Prisma ORM
          │
          ▼
       MySQL/MariaDB (somente após autorização)

Yampi ── webhook HMAC-SHA256 ──> POST /api/v1/webhooks/yampi
```

Monólito modular é a escolha deliberada: o domínio do MVP é pequeno,
transacional e não justifica microsserviços, filas ou consistência eventual
entre cadastros e pedidos. Os módulos têm fronteiras claras, mas compartilham
um único banco e transações locais.

## 3. Estrutura de diretórios

```text
BIOFLOVIT/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   │   └── 20261212000000_init/migration.sql
│   │   └── seed.ts
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── common/          # erros, paginação, serialização, validação
│   │   ├── config/          # ambiente validado
│   │   ├── prisma/
│   │   ├── auth/            # login, refresh, guards, decorators
│   │   ├── representatives/
│   │   ├── professionals/
│   │   ├── coupons/
│   │   ├── orders/          # pedidos e dashboards por papel
│   │   ├── yampi/           # cliente HTTP, parser e webhook
│   │   └── health/
│   ├── test/                # testes isolados, sem MySQL
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── login/
│   │   │   ├── admin/
│   │   │   ├── representante/
│   │   │   └── profissional/
│   │   ├── components/      # UI shadcn e componentes de domínio
│   │   ├── features/        # auth, cadastros, cupons, pedidos
│   │   ├── lib/             # API client, schemas, formatação
│   │   └── types/
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── ARQUITETURA.md
│   ├── API.md
│   ├── BANCO-DE-DADOS.md
│   ├── YAMPI.md
│   ├── SEGURANCA.md
│   └── OPERACAO.md
├── scripts/
│   ├── install.sh
│   ├── check.sh
│   ├── build.sh
│   ├── dev.sh
│   └── db-migrate.sh        # preparado, proibido sem autorização explícita
└── README.md
```

## 4. Modelo de dados

### Identidade e perfis

- `User`: identidade única de autenticação (`id`, `name`, `email`,
  `passwordHash`, `role`, `active`, timestamps). Papéis: `ADMIN`,
  `REPRESENTATIVE`, `PROFESSIONAL`.
- `Representative`: perfil 1:1 com `User`, com WhatsApp opcional.
- `Professional`: perfil 1:1 com `User`, obrigatoriamente vinculado a um
  `Representative`. Campos: `whatsapp`, `specialty`, `professionalType`,
  `registrationType`, `registrationNumber`, `registrationState`.
- `RefreshSession`: sessões de refresh com hash SHA-256 do token, expiração e
  revogação. Token puro nunca é persistido.

Separar `User` dos perfis evita três implementações de login e permite que as
chaves estrangeiras provem o tipo do vínculo: um profissional aponta para
`Representative`, não para um usuário genérico que poderia ser admin.

Tipos profissionais iniciais: `PHYSICIAN`, `NUTRITIONIST`, `DENTIST`,
`PHYSIOTHERAPIST`, `PSYCHOLOGIST`, `NURSE`, `PHARMACIST`, `OTHER`.

Tipos de registro iniciais: `CRM`, `CRN`, `CRO`, `CREFITO`, `CRP`, `COREN`,
`CRF`, `OTHER`. CRM não é universal. A combinação
`(registrationType, registrationNumber, registrationState)` é única.

### Comercial

- `Coupon`: cupom criado manualmente na Yampi e registrado no BioFlovit.
  Pertence a um profissional; guarda `code` normalizado e
  `yampiPromocodeId`. Ambos são únicos. Um profissional pode ter histórico de
  mais de um cupom; `active` controla o uso operacional.
- `Order`: pedido Yampi, único por `yampiOrderId`. Guarda número, loja,
  status, valores decimais, `promocodeId`, datas e a atribuição resolvida
  (`couponId`, `professionalId`, `representativeId`).
- `OrderItem`: título, SKU, quantidade e preço unitário dos itens.
- `WebhookEvent`: auditoria e idempotência. Guarda hash do corpo, tipo,
  pedido externo, estado do processamento e payload **minimizado**.

Minimização LGPD: o BioFlovit não precisa de CPF, endereço, telefone, token de
cliente ou payload bruto do comprador para atribuir vendas. Esses dados não são
persistidos. O payload minimizado contém somente campos do pedido, itens,
status e cupom necessários à auditoria.

Valores monetários usam `Decimal(12,2)` no MySQL e strings decimais na API.
IDs externos Yampi usam `BigInt` no banco e strings na API, evitando perda de
precisão em JavaScript. IDs internos são UUID.

### Regra de total vendido

Um pedido entra no total quando:

1. `paidAt` está preenchido; e
2. o status atual não é `cancelled` nem `refused`.

`paidAt` é registrado no evento `order.paid` ou quando uma transação do
payload está `paid`. Ele não é apagado quando o pedido avança para envio ou
entrega. Estornos e reembolsos estão fora do MVP e, portanto, não existe regra
inventada para eles.

O dashboard administrativo apresenta **somente** quantidade de profissionais
cadastrados e total vendido. Páginas operacionais de cadastro e pedidos são
separadas do dashboard.

## 5. Autenticação, autorização e segurança

- Senhas com Argon2id.
- Access token JWT curto, enviado como Bearer e mantido em memória no
  frontend.
- Refresh token aleatório, rotativo, em cookie `HttpOnly`, com hash no banco,
  expiração e revogação no logout/troca de senha.
- Guards de autenticação e papel; autorização de propriedade repetida nos
  services. Esconder botão no frontend não é controle de acesso.
- Validação estrita de DTOs, rejeição de campos desconhecidos, normalização de
  e-mail/código/UF e mensagens de erro sem vazamento de credenciais.
- Helmet, CORS por allowlist, limite de corpo, rate limit e limite mais severo
  no login.
- Segredos somente por variáveis de ambiente; `.env.example` sem valores reais.
- Webhook validado sobre o corpo bruto com comparação em tempo constante,
  antes do processamento. Assinatura inválida não grava pedido.
- Idempotência por hash do webhook e unicidade do pedido Yampi. Eventos fora de
  ordem não fazem o estado do pedido regredir.
- Sem exclusão física de representantes, profissionais, cupons ou pedidos no
  MVP: desativação preserva histórico e integridade.

## 6. Papéis e painéis

### Administrador

- Dashboard: profissionais cadastrados e total vendido, somente.
- Cadastra, edita, ativa e desativa representantes.
- Cadastra e edita profissionais de qualquer representante.
- Registra e edita cupons Yampi.
- Consulta todos os pedidos.

### Representante

- Vê somente seus profissionais, cupons e pedidos.
- Cadastra profissional já vinculado a si, opcionalmente com o cupom inicial.
- Registra/edita cupons dos próprios profissionais.
- Não consegue transferir profissional para outro representante.

### Médico/profissional de saúde

- Vê o próprio perfil, cupons, pedidos atribuídos e total vendido.
- Atualiza dados pessoais permitidos e a própria senha.
- Não vê outros profissionais nem dados de pacientes.

Cadastro inicial de administrador é feito por script de seed parametrizado por
ambiente, em etapa posterior e autorizada. Não há cadastro público: uma rota
pública permitiria spam, enumeração de representantes e vínculos falsos.

## 7. Contrato da API

Base: `/api/v1`. JSON em camelCase. Datas ISO 8601 UTC. Dinheiro e IDs Yampi
como strings. Listas paginadas:

```json
{
  "data": [],
  "meta": { "page": 1, "pageSize": 20, "total": 0, "totalPages": 0 }
}
```

### Auth e saúde

- `GET /health` → `{ status: "ok", timestamp }` (liveness, sem consultar DB)
- `POST /auth/login` `{ email, password }` → `{ accessToken, user }`
- `POST /auth/refresh` → `{ accessToken, user }`
- `POST /auth/logout` → `204`
- `GET /auth/me` → usuário autenticado
- `PATCH /auth/password` `{ currentPassword, newPassword }` → `204`

Usuário autenticado:

```ts
{
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "REPRESENTATIVE" | "PROFESSIONAL";
  representativeId: string | null;
  professionalId: string | null;
}
```

### Dashboards

- `GET /admin/dashboard` → `{ professionalsCount, totalSold }`
- `GET /representative/dashboard` →
  `{ professionalsCount, paidOrdersCount, totalSold }`
- `GET /professional/dashboard` →
  `{ paidOrdersCount, totalSold, coupons }`

### Representantes

- `GET /representatives?page&pageSize&search&active` (admin)
- `POST /representatives` (admin)
  `{ name, email, password, whatsapp? }`
- `GET /representatives/:id` (admin ou o próprio)
- `PATCH /representatives/:id` (admin)
  `{ name?, email?, whatsapp?, active? }`
- `PATCH /representative/profile` `{ name?, whatsapp? }`

### Profissionais

- `GET /professionals?page&pageSize&search&active&representativeId`
  (admin: todos; representante: somente os próprios)
- `POST /professionals` (admin/representante)
- `GET /professionals/:id` (admin, representante dono ou o próprio)
- `PATCH /professionals/:id` (admin ou representante dono)
- `PATCH /professional/profile` `{ name?, whatsapp?, specialty? }`

Criação:

```ts
{
  name: string;
  email: string;
  password: string;
  whatsapp: string;
  specialty: string;
  professionalType: ProfessionalType;
  registrationType: RegistrationType;
  registrationNumber: string;
  registrationState: string; // UF
  representativeId?: string; // obrigatório para admin; ignorado/forçado p/ rep.
  coupon?: { code: string; yampiPromocodeId: string };
}
```

### Cupons e Yampi

- `GET /coupons?page&pageSize&search&active&professionalId` (escopo do papel)
- `POST /coupons` `{ professionalId, code, yampiPromocodeId, active? }`
- `PATCH /coupons/:id` `{ code?, yampiPromocodeId?, active? }`
- `POST /yampi/coupons/resolve` `{ code }` →
  `{ code, yampiPromocodeId, active }`
- `POST /webhooks/yampi` (assinado) → `{ received: true, duplicate: boolean }`

Ao criar ou corrigir um cupom, pedidos ainda sem atribuição com o mesmo
`promocode_id` são atribuídos na mesma operação. Isso cobre o caso real de o
webhook chegar antes do registro manual do cupom.

`resolve` usa as credenciais Yampi do servidor, se configuradas, apenas para
descobrir o ID de um cupom já criado manualmente. O BioFlovit não cria cupons
na Yampi neste MVP. Sem credenciais, responde erro claro e o ID pode ser
informado manualmente.

### Pedidos

- `GET /orders?page&pageSize&search&status&professionalId&representativeId&paidOnly&dateFrom&dateTo`
- `GET /orders/:id`

Ambos aplicam escopo do papel no banco. Pedido sem cupom conhecido é visível ao
admin, mas não é atribuído por chute a profissional ou representante.

### Formas serializadas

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

## 8. Fluxo Yampi

1. Admin/representante cria o cupom manualmente na Yampi.
2. Registra `code` + `yampiPromocodeId` no BioFlovit, ou usa `resolve` para
   obter o ID a partir do código.
3. Yampi envia webhook assinado.
4. Backend valida HMAC sobre bytes brutos, rejeita assinatura inválida e
   deduplica pelo hash.
5. Parser aceita somente eventos de pedido conhecidos e extrai campos mínimos.
6. Pedido é criado/atualizado por `yampiOrderId`, sem regredir em eventos fora
   de ordem.
7. `promocode_id` localiza o cupom; profissional e representante são gravados
   como atribuição do pedido.
8. Totais são calculados dos pedidos pagos, nunca de contador solto sujeito a
   divergência.

## 9. Verificação permitida nesta etapa

Permitido: instalação de dependências, formatação/validação offline do schema,
geração do cliente Prisma, lint, typecheck, build e testes unitários/isolados
com mocks.

Proibido até autorização: qualquer conexão com MySQL de produção, migration
aplicada, `db push`, seed, consulta Prisma real ou API inicializada conectada
ao banco.

Build verde não prova integração com Hostinger ou Yampi real. O relatório de
entrega deve separar o que foi executado do que continua pendente.
