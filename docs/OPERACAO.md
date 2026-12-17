# BioFlovit — Operação

Procedimento preparado para etapas futuras. Nada aqui foi implantado: em
2026-12-12 frontend e backend foram verificados isoladamente (testes, lint,
typecheck e builds verdes), sem banco, sem Hostinger, sem Yampi real e sem ponta
a ponta. Não usar este documento como promessa de que a subida já funciona.

## Ambientes

| Ambiente | Uso | Dados |
| --- | --- | --- |
| Local offline | Instalação autorizada, typecheck, lint, testes isolados e build | Nenhum dado real; sem banco |
| Homologação descartável | Migration, seed de teste, API, CORS/cookie e Yampi de teste | Dados fictícios |
| Produção | Somente depois de homologação aprovada | Dados reais, backup e responsáveis definidos |

Nunca estrear migration, webhook ou cookie de produção diretamente na
produção. Segredos e bancos são diferentes por ambiente.

## Variáveis

Fonte exata: `backend/.env.example` e `frontend/.env.example`.

Backend: `NODE_ENV`, `PORT`, `DATABASE_URL`, `JWT_SECRET`,
`JWT_ACCESS_TTL_SECONDS`, `REFRESH_TTL_DAYS`, `CORS_ORIGINS`,
`COOKIE_SECURE`, `COOKIE_SAME_SITE`, `TRUST_PROXY`, `BODY_LIMIT_BYTES`,
`WEBHOOK_BODY_LIMIT_BYTES`, `YAMPI_WEBHOOK_SECRET`, `YAMPI_TIMEZONE`,
`YAMPI_API_BASE_URL`, `YAMPI_ALIAS`, `YAMPI_USER_TOKEN`,
`YAMPI_USER_SECRET_KEY`, `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.

Frontend: `NEXT_PUBLIC_API_URL`, incluindo `/api/v1` e embutida no build.

Cuidados:

- `connection_limit` da `DATABASE_URL` baixo e compatível com a quota real;
  o exemplo usa `5`, sem provar que esse é o limite da conta.
- `CORS_ORIGINS` sem `*`; HTTPS e cookie seguro em produção.
- `TRUST_PROXY` só atrás de proxy confiável.
- Credenciais opcionais da API Yampi: alias, token e segredo todos ou nenhum.
- Remover `ADMIN_PASSWORD` do ambiente depois do seed autorizado.
- Nunca registrar valores de segredos em log, ticket ou documentação.

## Ordem segura de subida futura

1. **Instalação local.** Já feita com autorização explícita, com lockfiles e
   cliente Prisma gerado offline; em máquina nova, `./scripts/install.sh`.
2. **Verificação offline completa.** `./scripts/check.sh` e
   `./scripts/build.sh`, corrigindo falhas reais e registrando resultados.
3. **Revisão de schema/migration.** SQL, unicidades, chaves, índices e versão
   de MySQL/MariaDB.
4. **Homologação descartável.** Banco próprio, migration versionada, seed
   fictício, API e frontend em HTTPS ou equivalente controlado.
5. **Autorização e isolamento.** Admin, dois representantes e dois
   profissionais; provar que ninguém vê o escopo alheio.
6. **Yampi de homologação.** Cupom manual, `resolve`, HMAC real,
   idempotência, fora de ordem, pendente e totais — checklist em
   [`YAMPI.md`](YAMPI.md).
7. **Hostinger confirmada.** Quota de conexões, versão do banco, limites,
   backup e restauração testada.
8. **Janela de produção.** Responsáveis, critério de parada, backup novo,
   migration protegida, seed separado e autorizado.
9. **Subida da API e do frontend.** API primeiro, `GET /api/v1/health`,
   depois frontend compilado com a `NEXT_PUBLIC_API_URL` correta.
10. **Validação pós-subida.** Login, refresh, logout, cadastros, cupom,
    webhook controlado, dashboards e logs sem segredos.
11. **Registro.** Atualizar [`STATUS-VERIFICACAO.md`](STATUS-VERIFICACAO.md)
    com evidência, incluindo o que falhou.

Comandos preparados:

```bash
./scripts/install.sh
./scripts/check.sh
./scripts/build.sh
./scripts/dev.sh --frontend-only
./scripts/dev.sh
```

`install`, `check` e `build` não tocam banco. `check` não roda migration nem
seed. `dev` não aplica migration; a API exige banco autorizado já configurado.
Migration é só `scripts/db-migrate.sh`, com confirmações explícitas descritas
em [`BANCO-DE-DADOS.md`](BANCO-DE-DADOS.md).

Scripts npm reais:

- Backend: `build`, `start`, `start:dev`, `start:prod`, `lint`, `typecheck`,
  `test`, `prisma:format`, `prisma:generate`, `prisma:validate`,
  `db:migrate:deploy`, `db:seed`.
- Frontend: `dev`, `build`, `start`, `lint`, `typecheck`, `test`,
  `test:watch`.

## Backup

Antes de produção, definir e testar:

- frequência, retenção e local fora do banco de origem;
- criptografia e quem pode restaurar;
- backup imediatamente anterior a cada migration;
- restauração em ambiente descartável, com conferência de tabelas e totais;
- cópia das configurações sem segredos em texto puro no repositório.

Backup nunca testado não é plano de recuperação. Nenhum backup real existe
nesta etapa porque nenhum banco foi acessado.

## Logs e observabilidade

O MVP não deve logar senha, token, cookie, `DATABASE_URL`, segredo HMAC,
credenciais Yampi ou payload bruto do comprador.

Registrar, no mínimo operacional futuro: início da API, erros sem segredos,
resultado de webhook por tipo/pedido externo/duplicidade e falhas de banco.
`GET /api/v1/health` é liveness sem consultar o banco; portanto, saúde verde
**não** prova MySQL, Yampi ou login.

Alertas, métricas e retenção de logs ainda não foram implantados nem
testados.

## Rollback

- **Frontend:** voltar ao build anterior conhecido; lembrar que
  `NEXT_PUBLIC_API_URL` está embutida no build.
- **Backend:** voltar ao artefato anterior somente se ele for compatível com o
  schema já aplicado.
- **Migration:** não presumir “down” automático. Parar escritas, preservar
  logs, avaliar migration corretiva ou restauração do backup testado.
- **Webhook:** se a API estiver incorreta, desativar/pausar o destino na Yampi
  conforme o painel real e reconciliar eventos depois; não aceitar evento sem
  HMAC para “não perder venda”.
- **Segredo vazado:** rotacionar, invalidar sessões quando aplicável e revisar
  logs.

Qualquer rollback de banco exige decisão do responsável e registro do impacto
em pedidos recebidos na janela.

## Troubleshooting sem chute

| Sintoma | Primeira conferência |
| --- | --- |
| Frontend abre, dados falham | `NEXT_PUBLIC_API_URL` do build, API no ar, `/api/v1/health`. Sem API, erro é esperado; não há dados falsos. |
| Login funciona, refresh não | Origem exata no CORS com credenciais, HTTPS, `COOKIE_SECURE`, `COOKIE_SAME_SITE` e domínios reais. |
| `503` no webhook | `YAMPI_WEBHOOK_SECRET` ausente no servidor, segundo o exemplo de ambiente. |
| HMAC inválido | Corpo bruto alterado por proxy, segredo de outro ambiente ou header ausente. Não desligar a validação. |
| Cupom não atribui | `yampiPromocodeId` local versus `resource.promocode_id`; código textual sozinho não basta. |
| `resolve` falha | Alias/token/segredo incompletos ou cupom inexistente; ID manual continua possível. |
| Total divergente | `paidAt`, status `cancelled`/`refused`, duplicidade por `yampiOrderId` e valores decimais. Estorno está fora do MVP. |
| Erro de conexões Hostinger | Parar, confirmar quota e `connection_limit`; não aumentar pool às cegas nem repetir migration. |
| Backend não compila | Em 2026-12-12 compilava (build verde). Reproduzir com a saída real; se o postinstall do Prisma falhar por rede, ver o episódio do `ECONNRESET` em `backend/README.md`. |

Não declarar causa raiz sem log, resposta ou reprodução. Separar fato,
hipótese e próximo teste.

## E-mail de boas-vindas do profissional (SMTP)

Para ativar o envio automático ao criar o login do profissional, definir nas
variáveis do servidor da API: `SMTP_HOST`, `SMTP_PORT` (padrão 587),
`SMTP_SECURE` (`true` para TLS direto, ex. porta 465; `false` para
STARTTLS, ex. 587), `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` (remetente,
ex. `BioFlovit <nao-responda@exemplo.com>`) e, se o endereço público mudar,
`APP_URL` (padrão de exemplo `https://sistema.exemplo.com`). Sem
`SMTP_HOST` ou `MAIL_FROM`, o cadastro funciona e o e-mail é pulado com
registro em log; falha de envio também não desfaz o cadastro e aparece como
`welcomeEmail: "failed"` na resposta da criação. A senha provisória só vai
no e-mail para o próprio profissional; nunca em log. Recomenda-se caixa
remetente do domínio com SPF/DKIM configurados para não cair em spam.
