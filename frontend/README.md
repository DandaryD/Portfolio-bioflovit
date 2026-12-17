# BioFlovit — Frontend

Aplicação web dos três painéis do BioFlovit: administrador, representante e
profissional de saúde. Programada contra o contrato de
[`../docs/ARQUITETURA.md`](../docs/ARQUITETURA.md); nenhuma tela usa dados
falsos — tudo vem da API, com estados reais de carregamento, erro, vazio e
sucesso.

Não existem, por definição do MVP: painel ou cadastro de pacientes,
comissões, repasses, telemedicina, agendamentos, chat, prontuários, planos
recorrentes, estornos/reembolsos e cadastro público. Checkout e pagamento
continuam na Yampi; cupons são criados manualmente lá e registrados aqui.

## Como rodar

Requer Node.js 20 ou superior (desenvolvido e verificado com Node v24 e
npm 10).

```bash
npm install
cp .env.example .env.local   # ajuste NEXT_PUBLIC_API_URL
npm run dev                  # http://localhost:3000
```

| Comando             | O que faz                                             |
| ------------------- | ----------------------------------------------------- |
| `npm run dev`       | Servidor de desenvolvimento                           |
| `npm run build`     | Build de produção (não precisa de backend/banco)      |
| `npm run start`     | Sobe o build de produção                              |
| `npm run lint`      | ESLint (config do Next.js)                            |
| `npm run typecheck` | `tsc --noEmit` em modo estrito                        |
| `npm test`          | Testes isolados com Vitest (sem API, sem banco)       |

## Variáveis de ambiente

| Variável              | Obrigatória | Descrição                                                                 |
| --------------------- | ----------- | ------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL` | Na prática  | URL base da API **incluindo** `/api/v1`. Sem ela, o código usa `http://localhost:3001/api/v1`. |

A porta do backend não é fixada no contrato de arquitetura; `3001` é apenas o
padrão local deste frontend (o Next.js ocupa a `3000`). Configure a URL real
em `.env.local` e, em produção, no ambiente de build — variáveis
`NEXT_PUBLIC_*` são embutidas no build.

Requisitos do lado do backend para a sessão funcionar no navegador:

- CORS permitindo **exatamente** a origem deste frontend, com credenciais
  (`credentials: true`), porque toda requisição usa `credentials: "include"`;
- cookie de refresh `HttpOnly` com `SameSite`/`Secure` compatíveis com os
  domínios reais de frontend e API (em produção, HTTPS nos dois).

## Autenticação e autorização

- Login real em `POST /auth/login`. O access token JWT fica **somente em
  memória** (`src/lib/api.ts`): nunca em `localStorage`, `sessionStorage` ou
  cookie acessível a JavaScript.
- Ao abrir a aplicação, um refresh silencioso (`POST /auth/refresh`, cookie
  HttpOnly) restaura a sessão. Sem cookie válido, o destino é `/login`.
- Em `401`, o cliente faz **um** refresh — compartilhado entre requisições
  concorrentes, porque o token é rotativo — e repete a requisição **uma**
  vez. Se ainda falhar, a sessão local é encerrada. Não há laço de retry.
- Logout chama `POST /auth/logout` e limpa token e cache de queries mesmo se
  a API não responder.
- Troca de senha encerra a sessão local e volta ao login, porque o backend
  revoga as sessões de refresh nessa operação.
- Rotas são protegidas por papel (`src/features/auth/require-role.tsx`):
  papel errado é redirecionado ao próprio painel. Isso é navegação; o
  controle de acesso real é do backend (guards + escopo nos services).

## Rotas

| Área           | Rotas                                                                                          |
| -------------- | ---------------------------------------------------------------------------------------------- |
| Público        | `/` (decide o destino), `/login`                                                               |
| Administrador  | `/admin`, `/admin/representantes`, `/admin/profissionais`, `/admin/cupons`, `/admin/pedidos`, `/admin/pedidos/[id]`, `/admin/conta` |
| Representante  | `/representante`, `/representante/profissionais`, `/representante/cupons`, `/representante/pedidos`, `/representante/pedidos/[id]`, `/representante/perfil` |
| Profissional   | `/profissional`, `/profissional/pedidos`, `/profissional/pedidos/[id]`, `/profissional/perfil` |

O dashboard administrativo mostra **somente** a quantidade de profissionais
cadastrados e o total vendido. `/admin/conta` existe apenas para a conta do
próprio admin trocar a senha; não é uma segunda tela de métricas.

## Decisões técnicas

- **Next.js App Router, tudo autenticado no cliente.** Nenhuma página busca
  dados no servidor: o token vive em memória no navegador e o build não
  depende de backend ou MySQL no ar.
- **Componentes shadcn/ui escritos à mão** em `src/components/ui` (sem CLI
  interativa), com Radix em Dialog, Label e Slot. Selects são nativos
  estilizados (`native-select.tsx`): listas de profissionais podem ser longas
  e o controle nativo tem busca por teclado e acessibilidade do sistema.
- **Dinheiro sem ponto flutuante.** A API envia strings decimais;
  `src/lib/format.ts` formata com `BigInt`, inclusive subtotal de item. IDs
  Yampi também permanecem strings do início ao fim.
- **Sem CRM universal.** `professionalType`, `registrationType`,
  `registrationNumber` e `registrationState` são independentes, com as oito
  categorias e os oito tipos de registro do contrato.
- **Cupom inicial opcional, mas completo.** Código e ID Yampi andam juntos;
  o botão “Buscar ID na Yampi” chama `POST /yampi/coupons/resolve` e, sem
  credenciais no servidor, exibe o erro da API e mantém a digitação manual.
- **Selects completos.** Opções de representante/profissional percorrem todas
  as páginas (`fetchAllPages`, `pageSize=100`); listas operacionais continuam
  paginadas de 20 em 20, com busca com debounce.
- **Status do pedido é texto livre.** O contrato só documenta os aliases
  `cancelled` e `refused`; inventar uma lista de status da Yampi seria chute.
  A tela exibe `statusName` quando a API o fornece.
- **Datas de filtro são dias locais** convertidos para ISO 8601 UTC; exibição
  em pt-BR.
- **Invalidação ampla após mutações de cupom/profissional**, porque registrar
  ou corrigir um cupom pode atribuir pedidos pendentes e mudar dashboards.

### Premissas onde o contrato é silencioso

Conferidas por leitura de código contra os DTOs do backend na revisão final
de integração (2026-12-12) e alinhadas; continuam sem prova numa API no ar:

1. `PATCH /professionals/:id` aceita os mesmos campos cadastrais da criação
   (sem senha e sem cupom), mais `active`; `representativeId` só é enviado
   pelo admin — representante nunca transfere profissional.
2. Senha mínima de 8 caracteres na validação do frontend. A autoridade é o
   DTO do backend; mensagens de erro da API são exibidas como vieram.
3. `pageSize=100` é aceito nas listas usadas para seleção.
4. WhatsApp vazio em edição de representante/perfil é **omitido** do PATCH
   (não apaga o valor atual), porque o contrato não define `null` explícito.
5. Endpoints de perfil e de atualização respondem a entidade serializada;
   o frontend não depende de campos além dos documentados.

## Versões

Fixadas em majors estáveis e conhecidos, com `package-lock.json`. Em
dezembro de 2026 o registro já oferecia Next.js 16, TypeScript 7, Zod 4,
Vitest 5 e ESLint 10; eles foram evitados de propósito: este painel não
ganha nada com o major mais novo e perderia previsibilidade de API
(especialmente Zod 4 e TypeScript 7). A atualização deve ser uma tarefa
própria, com a suíte verde antes e depois.

Instalado e verificado nesta máquina: Next.js 15.5.29, React 19.3.1,
TypeScript 5.9.3, Tailwind CSS 4.3.5, Zod 3.25.76, React Hook Form 7.93.0,
`@hookform/resolvers` 5.9.2, TanStack Query 5.108.7, Vitest 3.2.7,
ESLint 9.39.5 e lucide-react 0.460.0.

## Testes

`npm test` roda testes isolados, sem API nem banco:

- `src/lib/api.test.ts` — Bearer em memória, `credentials: "include"`,
  refresh único e retry único em 401, ausência de laço, login sem refresh,
  mensagens de validação do NestJS, 204, falha de rede, paginação completa;
- `src/lib/schemas.test.ts` — nutricionista com CRN e demais categorias,
  representante obrigatório só para admin, cupom inicial completo, UF,
  WhatsApp, ID Yampi como string, corpos de requisição sem transferência
  indevida, troca de senha;
- `src/lib/format.test.ts` — BRL exato em valores que `Number` perderia,
  arredondamento, subtotal, entradas inválidas, datas pt-BR;
- `src/lib/auth-routing.test.ts` — destino por papel e decisões de proteção
  de rota.

## O que não foi testado aqui

Build, lint, typecheck e testes isolados **não** provam a integração real.
Continuam pendentes, porque dependem de autorização e de serviços fora desta
pasta: API NestJS no ar, MySQL/MariaDB da Hostinger (conexão proibida nesta
etapa), credenciais e webhooks reais da Yampi, CORS/cookie entre os domínios
de produção e teste de ponta a ponta no navegador com dados reais.
