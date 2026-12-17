# BioFlovit — Banco de dados

> **Nada neste documento foi executado contra um banco.** Em 2026-12-12 não
> houve conexão com MySQL/MariaDB/Hostinger, migration aplicada, `db push`,
> consulta Prisma real ou seed. O backend foi instalado e verificado
> localmente após autorização (Prisma offline, testes com mocks, lint,
> typecheck e build verdes); isso não tocou banco nenhum.

Este é o desenho contratual de [`ARQUITETURA.md`](ARQUITETURA.md). A
migration SQL inicial foi conferida à mão contra o schema (tabelas, enums,
unicidades, índices e FKs) e **não aplicada**; conferir de novo antes de
qualquer banco real.

## Modelo

| Entidade | Responsabilidade |
| --- | --- |
| `User` | Identidade única de autenticação: nome, e-mail, hash Argon2id, papel (`ADMIN`, `REPRESENTATIVE`, `PROFESSIONAL`), `active` e timestamps. |
| `Representative` | Perfil 1:1 com `User`; WhatsApp opcional. |
| `Professional` | Perfil 1:1 com `User`, obrigatoriamente ligado a um `Representative`; WhatsApp, especialidade, `professionalType`, `registrationType`, `registrationNumber`, `registrationState`. |
| `RefreshSession` | Hash SHA-256 do refresh token, expiração e revogação. Token puro nunca é persistido. |
| `Coupon` | Cupom manual da Yampi registrado para um profissional; `code` normalizado, `yampiPromocodeId`, `active`. |
| `Order` | Pedido Yampi único por `yampiOrderId`; número, loja, status, valores, `promocodeId`, datas e atribuição resolvida. |
| `OrderItem` | Título, SKU, quantidade e preço unitário do item. |
| `WebhookEvent` | Auditoria/idempotência: hash do corpo, tipo, pedido externo, estado e payload minimizado. |

Não existem tabelas de pacientes, comissões, repasses, telemedicina,
agendamento, chat, prontuário, recorrência ou estorno/reembolso no MVP.

## Relacionamentos e integridade

```text
User 1──0..1 Representative 1──N Professional N──1 User
User 1──N RefreshSession
Professional 1──N Coupon
Coupon 1──N Order        (atribuição pode estar ausente)
Professional 1──N Order  (atribuição resolvida, pode estar ausente)
Representative 1──N Order (atribuição resolvida, pode estar ausente)
Order 1──N OrderItem
```

- Separar `User` dos perfis permite uma única autenticação e faz a chave
  estrangeira provar o tipo do vínculo: profissional aponta para
  `Representative`, não para um usuário genérico.
- Um profissional pode ter histórico de mais de um cupom.
- Pedido sem cupom conhecido permanece sem atribuição; nunca é atribuído por
  chute.
- Ao registrar/corrigir cupom, pedidos pendentes com o mesmo
  `promocode_id` são atribuídos na mesma operação.
- Sem exclusão física de representantes, profissionais, cupons ou pedidos no
  MVP: desativação preserva histórico e integridade referencial.
- Totais são calculados dos pedidos, não de contador solto.

## Unicidades

Em nível de desenho:

- e-mail normalizado de `User`;
- perfil por usuário nas relações 1:1;
- `(registrationType, registrationNumber, registrationState)` do
  profissional;
- `Coupon.code` normalizado;
- `Coupon.yampiPromocodeId`;
- `Order.yampiOrderId`;
- hash do corpo em `WebhookEvent`, para idempotência;
- hash do refresh token em `RefreshSession`.

CRM não é universal. Tipos profissionais iniciais: `PHYSICIAN`,
`NUTRITIONIST`, `DENTIST`, `PHYSIOTHERAPIST`, `PSYCHOLOGIST`, `NURSE`,
`PHARMACIST`, `OTHER`. Registros: `CRM`, `CRN`, `CRO`, `CREFITO`, `CRP`,
`COREN`, `CRF`, `OTHER`.

## Índices em nível de desenho

Além de chaves primárias, estrangeiras e unicidades, o desenho pede acesso
eficiente por:

- papel e estado ativo de usuários/perfis;
- representante do profissional;
- profissional e estado ativo do cupom;
- `promocodeId`, cupom, profissional e representante do pedido;
- status, `paidAt` e data do pedido, para listas e total vendido;
- pedido dos itens;
- tipo, pedido externo e estado dos eventos de webhook;
- usuário, expiração e revogação das sessões de refresh.

Esta lista não afirma que cada índice já foi validado no MySQL. A conferência
schema × migration × consultas reais é etapa posterior, primeiro offline e
depois, com autorização, em ambiente descartável antes da produção.

## Tipos monetários e IDs

- IDs internos: UUID.
- Dinheiro: `Decimal(12,2)` no MySQL e string decimal na API. Nunca `float`,
  `double` ou `Number` para total.
- IDs externos Yampi: `BigInt` no banco e string na API, sem perda de
  precisão em JavaScript.
- Datas da API em ISO 8601 UTC. Data Yampi sem timezone usa
  `YAMPI_TIMEZONE` (`America/Sao_Paulo` no exemplo).

## Regra do total vendido

Um pedido entra no total quando:

1. `paidAt` está preenchido; e
2. o status atual não é `cancelled` nem `refused`.

`paidAt` é registrado em `order.paid` ou quando uma transação do payload está
`paid`, e não é apagado quando o pedido avança para envio/entrega. Eventos
fora de ordem não fazem o estado regredir. Estornos e reembolsos estão fora do
MVP; não existe regra inventada para eles.

O dashboard administrativo mostra somente quantidade de profissionais
cadastrados e total vendido.

## Minimização de dados

Não persistir CPF, endereço, telefone, token de cliente ou payload bruto do
comprador. `WebhookEvent` guarda somente campos de pedido, itens, status e
cupom necessários à auditoria. Veja [`SEGURANCA.md`](SEGURANCA.md) e
[`YAMPI.md`](YAMPI.md).

## Procedimento futuro e seguro — não executado

Só depois de autorização explícita, nesta ordem:

1. **Verificar o backend offline.** Instalar dependências, gerar lockfile e
   cliente Prisma, validar schema, rodar typecheck, lint, testes isolados e
   build. Corrigir divergências antes de pensar em banco.
2. **Conferir schema e migration.** Ler o SQL inteiro, unicidades, chaves
   estrangeiras, índices, charset/collation e compatibilidade com a versão
   real de MySQL/MariaDB.
3. **Usar ambiente descartável primeiro.** Banco local ou de homologação,
   nunca estrear migration em produção.
4. **Confirmar a Hostinger por escrito.** Quota de conexões resolvida, limites
   do plano, host, banco, usuário e `connection_limit` baixo e explícito na
   `DATABASE_URL`. O exemplo traz `connection_limit=5&pool_timeout=20`, mas o
   valor real depende da quota confirmada.
5. **Fazer e testar backup.** Backup anterior à migration, guardado fora do
   banco, com restauração testada em ambiente descartável. Banco novo e vazio
   também deve ser registrado como tal, não presumido.
6. **Janela e responsáveis.** Definir horário, quem autoriza, quem executa e
   critério de rollback. Não rodar `db push` em produção.
7. **Aplicar somente migrations versionadas**, pelo script protegido:

   ```bash
   export DATABASE_URL='<url-real-fornecida-fora-do-repositorio>'
   export BIOFLOVIT_MIGRATION_AUTORIZADA=SIM
   export BIOFLOVIT_BACKUP_E_QUOTA_OK=SIM
   ./scripts/db-migrate.sh
   ```

   O script recusa sem `DATABASE_URL` exportada ou sem as duas confirmações,
   não imprime a URL e chama apenas `npm run db:migrate:deploy`
   (`prisma migrate deploy`). Ele não faz seed.
8. **Seed separado e autorizado.** Preencher `ADMIN_NAME`, `ADMIN_EMAIL` e
   `ADMIN_PASSWORD` fora do repositório e, somente se for a etapa aprovada,
   rodar `npm --prefix backend run db:seed`. Depois, remover a senha inicial
   do ambiente e trocá-la pelo fluxo normal.
9. **Validar sem maquiagem.** Estado das migrations, login do admin, cadastros
   de homologação, cupom, webhook assinado de teste e totais. Registrar o que
   realmente passou em [`STATUS-VERIFICACAO.md`](STATUS-VERIFICACAO.md).

Se qualquer etapa falhar: parar, preservar logs sem segredos, não repetir
migration às cegas e decidir rollback conforme [`OPERACAO.md`](OPERACAO.md).
