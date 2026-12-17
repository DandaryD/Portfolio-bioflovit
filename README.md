# BioFlovit

Sistema web para gestão comercial de representantes e profissionais de saúde,
com atribuição de vendas por cupom de desconto.

O BioFlovit cadastra representantes e profissionais de saúde (médicos,
nutricionistas e outras categorias), registra os cupons que cada profissional
usa na plataforma de e-commerce **Yampi** e atribui automaticamente cada
pedido pago ao profissional e ao representante correspondentes, via webhook
assinado. O checkout e o pagamento continuam na Yampi; o BioFlovit é a camada
de gestão e atribuição.

> Cópia de portfólio: o código está comentado em português, arquivo por
> arquivo, explicando o papel de cada parte e as regras de negócio. Nenhum
> dado real, credencial ou configuração de produção faz parte deste
> repositório; os exemplos são fictícios.

## Funcionalidades

- **Três painéis autenticados** com controle de acesso por papel:
  - **Administrador** — visão geral (quantidade de profissionais e total
    vendido), representantes, profissionais, cupons, pedidos e solicitações.
  - **Representante** — cadastra e acompanha somente os profissionais da
    própria carteira, os cupons deles e as vendas atribuídas.
  - **Profissional de saúde** — acompanha as próprias vendas, o perfil e
    solicita **amostra de produto** ou **bolsa para congresso/evento**.
- **Solicitações de amostra e bolsa**: o profissional solicita no painel
  dele; somente o administrador vê os formulários, aprova, recusa ou marca
  como atendido, com botão de contato por WhatsApp ao lado de cada
  solicitação.
- **Cupons Yampi**: o cupom é criado manualmente na Yampi e registrado no
  BioFlovit com código e ID interno (`promocode_id`); um botão consulta a
  API da Yampi e descobre o ID pelo código.
- **Webhook de pedidos**: eventos de pedido da Yampi são validados por
  assinatura HMAC sobre o corpo bruto, deduplicados (idempotência), protegidos
  contra eventos fora de ordem e atribuídos pelo cupom — inclusive quando o
  cupom é registrado depois da venda. Dados pessoais do comprador (CPF,
  endereço, telefone) não são persistidos.
- **Importador de vendas antigas** com modo de simulação (`--dry-run`),
  idempotente por ID do pedido.
- **Autenticação**: senha com Argon2id, JWT de acesso curto e refresh token
  rotativo em cookie HttpOnly com hash no banco. Sem cadastro público.

## Arquitetura e stack

Monólito modular em dois projetos TypeScript:

| Camada | Tecnologias |
| --- | --- |
| Backend | NestJS 11, Prisma 6, MySQL/MariaDB, JWT, Argon2id (hash-wasm), class-validator, Helmet, throttling |
| Frontend | Next.js 15 (App Router), React 19, Tailwind CSS 4, shadcn/ui, TanStack Query, React Hook Form, Zod |
| Testes | Jest (backend) e Vitest (frontend), ESLint, typecheck estrito |

Decisões que valem destaque:

- Valores monetários sempre em centavos inteiros, nunca `float`.
- Usuário de autenticação separado dos perfis de representante e profissional.
- Desativação em vez de exclusão física, para preservar o histórico comercial.
- Atribuição de venda gravada como retrato do vínculo no momento do pedido.
- Minimização de dados no webhook: só o necessário para atribuir e auditar.

A documentação detalhada está em [`docs/`](docs/): arquitetura, API, banco de
dados, integração Yampi, segurança e operação.

## Estrutura

```text
.
├── backend/    # API NestJS: autenticação, painéis, cupons, webhook Yampi
│   ├── prisma/ # schema, migrations e seed do primeiro administrador
│   ├── scripts/# seed e importador de vendas antigas (JS puro)
│   ├── src/    # módulos por domínio (auth, orders, coupons, requests…)
│   └── test/   # testes de domínio, validação, Yampi e solicitações
├── frontend/   # Next.js com os três painéis
│   └── src/    # rotas por papel, features, componentes e lib
└── docs/       # arquitetura, API, banco, Yampi, segurança e operação
```

## Como rodar localmente

Pré-requisitos: Node.js 20+ e um MySQL/MariaDB local.

### Backend

```bash
cd backend
cp .env.example .env   # preencha DATABASE_URL local e um JWT_SECRET próprio
npm ci
npx prisma generate
npx prisma migrate deploy
npm run db:seed        # cria o primeiro administrador a partir do .env
npm run start:dev      # API em http://localhost:3001/api/v1
```

### Frontend

```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev            # http://localhost:3000
```

As variáveis de integração com a Yampi são opcionais para rodar local: sem
elas, o restante do sistema funciona e apenas a consulta de cupom e o webhook
ficam indisponíveis. Veja `backend/.env.example` — todos os valores são
placeholders.

## Testes

```bash
cd backend  && npm test && npm run lint && npm run typecheck && npm run build
cd frontend && npm test && npm run lint && npm run typecheck && npm run build
```

Cobertura atual: 58 testes no backend (domínio, validação/autenticação,
webhook e cupons Yampi, importador, solicitações e RBAC) e 42 no frontend
(cliente de API com refresh, schemas, roteamento por papel, formatação e
WhatsApp).

## Fora do escopo

Pacientes, telemedicina, agendamento, chat, prontuário, comissões/repasses e
estornos não fazem parte deste sistema.
