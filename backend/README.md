# BioFlovit — Backend

API NestJS dos três painéis do BioFlovit (administrador, representante e
profissional de saúde) e da integração com a Yampi, contra o contrato de
[`../docs/ARQUITETURA.md`](../docs/ARQUITETURA.md). Base: `/api/v1`, porta
padrão **3001**.

Fora do MVP, ausentes de propósito: pacientes, comissões, repasses,
telemedicina, agendamentos, chat, prontuários, recorrência, estornos/
reembolsos e cadastro público. Checkout e pagamento continuam na Yampi;
cupons são criados manualmente lá e registrados aqui com código +
`yampiPromocodeId`, porque o webhook de pedido traz `promocode_id`.

> **Restrição vigente:** nenhuma conexão com o MySQL/MariaDB de produção da
> Hostinger foi feita. Migration e seed estão apenas preparados; aplicá-los
> exige autorização explícita, depois de confirmada a quota de conexões.

## Como rodar (quando houver banco autorizado)

Requer Node.js 20+ (verificado com Node v24.22.1 e npm 10.9.4).

```bash
npm install
cp .env.example .env   # preencher segredos reais; nunca commitar
npm run prisma:generate
npm run build
npm run start          # http://localhost:3001/api/v1
```

| Comando | O que faz |
| --- | --- |
| `npm run start:dev` | Desenvolvimento com watch (precisa de banco autorizado) |
| `npm run build` / `npm run start` | Build NestJS / sobe `dist/main.js` |
| `npm run lint` | ESLint, sem avisos |
| `npm run typecheck` | `tsc --noEmit` estrito |
| `npm test` | Jest isolado com mocks: sem MySQL, sem Yampi |
| `npm run prisma:format` / `prisma:validate` / `prisma:generate` | Offline, não conectam |
| `npm run db:migrate:deploy` / `db:seed` | **Banco real — só em etapa autorizada** |

## Variáveis de ambiente

Todas documentadas em [`.env.example`](.env.example), sem segredos reais.
Obrigatórias: `DATABASE_URL` (mysql://, com `connection_limit` baixo e
explícito para a quota da Hostinger) e `JWT_SECRET` (mínimo 32 caracteres).
Principais opcionais: `PORT=3001`, `CORS_ORIGINS` (allowlist, sem `*`),
`JWT_ACCESS_TTL_SECONDS=900`, `REFRESH_TTL_DAYS=7`, `COOKIE_SECURE`,
`COOKIE_SAME_SITE`, `TRUST_PROXY`, limites de corpo, `YAMPI_WEBHOOK_SECRET`
(sem ela o webhook responde 503 e nada é aceito sem assinatura),
`YAMPI_TIMEZONE` e as três credenciais opcionais da API Yampi
(`YAMPI_ALIAS`, `YAMPI_USER_TOKEN`, `YAMPI_USER_SECRET_KEY` — juntas ou
nenhuma), usadas só para descobrir o ID de um cupom já criado à mão.
`ADMIN_NAME/ADMIN_EMAIL/ADMIN_PASSWORD` são só do seed futuro.

A API valida o ambiente na inicialização e recusa subir com configuração
inválida (segredo curto, CORS curinga, cookie inseguro em produção, Yampi
pela metade).

## Segurança e regras

- Argon2id (OWASP: m=19 MiB, t=2, p=1); login com custo igual para e-mail
  inexistente; senha mínima de 8 caracteres nos DTOs, 10 no seed do admin.
- Access token JWT HS256 curto; refresh aleatório rotativo em cookie
  `HttpOnly` restrito a `/api/v1/auth`, só o hash SHA-256 no banco, revogação
  em logout/troca de senha/desativação e derrubada de todas as sessões em
  reuso de token revogado. POSTs de cookie com `Origin` fora da allowlist
  são recusados.
- Guards de autenticação e papel + propriedade/escopo nos services e nas
  cláusulas das consultas. Fora do escopo é 404, não pista.
- DTOs estritos (campo desconhecido é erro), normalização de e-mail, cupom,
  registro, UF e WhatsApp, `pageSize` até 100, status de pedido como texto
  livre. Helmet, CORS por allowlist com credenciais, limite de corpo e rate
  limit (login mais severo; webhook sem limite por IP, protegido por
  assinatura, corpo e idempotência).
- Webhook Yampi: HMAC-SHA256 Base64 sobre os bytes brutos com comparação em
  tempo constante, antes de qualquer gravação; idempotência por hash do
  corpo; eventos fora de ordem não regridem o pedido; `paidAt` travado;
  atribuição por `promocode_id` como fato histórico; payload minimizado —
  CPF, endereço, telefone, e-mail e tokens do comprador nunca são persistidos.
- Total vendido = soma dos pedidos com `paidAt` e status diferente de
  `cancelled`/`refused`. Dashboard admin só `professionalsCount` e
  `totalSold`. Dinheiro `Decimal(12,2)` e IDs Yampi `BigInt`, strings na API.
- Sem exclusão física: desativação preserva histórico. Cupom não muda de
  dono; corrigir o ID Yampi desvincula pedidos que não correspondem mais e
  atribui os pendentes do ID novo.

## Versões

Majors estáveis e conhecidos, com `package-lock.json`: NestJS 11.2.12
(CLI 11.0.24, config 4.0.4, jwt 11.0.2, throttler 6.8.0), Prisma 6.19.3,
TypeScript 5.9.3, Express 5.3.0, argon2 0.45.3, class-validator 0.14.4,
Helmet 8.3.1, Jest 29.7.0, ESLint 9.39.5. Prisma 7 e TypeScript 7 foram
evitados de propósito nesta reconstrução: mudam configuração/API sem ganho
para o MVP; a atualização deve ser tarefa própria, com a suíte verde antes e
depois. Aviso conhecido: `package.json#prisma` (seed) é depreciado no Prisma
7, válido no 6.

## Verificação real em 2026-12-12

Executado nesta máquina, após autorização explícita do usuário para repetir a
instalação e as verificações locais:

- `npm install` comum falhou duas vezes no postinstall dos engines do Prisma
  (`ECONNRESET` no download pelo Node nesta rede). Contorno registrado, sem
  esconder: `npm install --ignore-scripts` (**696 pacotes**,
  `package-lock.json` gerado) e download por `curl` dos três engines oficiais
  do commit exato do `@prisma/engines-version` instalado, para
  `node_modules/@prisma/engines/`. Em rede normal, `npm install` simples é o
  caminho esperado — mas isso não foi o que aconteceu aqui.
- `prisma format`, `prisma validate` e `prisma generate` offline, com
  `DATABASE_URL` fictícia local só para validação: verdes.
- Migration SQL inicial conferida à mão e por nomes contra o schema: 8
  models/tabelas, enums, colunas, tipos, unicidades, índices e FKs nomeados
  coincidem. **Não aplicada.**
- `npm test`: **4 suítes, 40 testes, todos verdes** — HMAC válido/inválido e
  corpo bruto, parser/minimização de PII, `paidAt`, dinheiro exato, datas com
  fuso, idempotência, fora de ordem, atribuição por `promocode_id`, registro
  tardio/correção de cupom, escopo por papel, dashboards e total vendido,
  DTOs (CRN, UF, `pageSize=100`, campo desconhecido), Argon2id, refresh
  rotativo/reuso e ambiente.
- `npm run lint`, `npm run typecheck` e `npm run build`: verdes.

## O que NÃO foi testado

MySQL/MariaDB real ou Hostinger, migration aplicada, seed, consultas Prisma
reais, API inicializada conectada ao banco, credenciais e webhooks reais da
Yampi, CORS/cookie entre domínios de produção e teste de ponta a ponta com o
frontend. Testes com mocks provam a lógica e as cláusulas montadas, não o
comportamento do banco nem o payload real da loja.
