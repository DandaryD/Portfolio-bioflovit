# BioFlovit — Implantação Hostinger (preparada, NÃO executada)

Estado em 2026-12-12: projeto terminado e verificado localmente no PC
(`C:\Users\kali2\Desktop\BioFlovit`), sem deploy, sem DNS, sem conexão com
MySQL de produção e sem Yampi real. Este documento é o passo a passo para
quando Sudo autorizar expressamente a subida.

Plano visto na captura do hPanel: **Premium Web Hosting**, com MySQL e
FTP/SSH. Segundo a documentação oficial da Hostinger
(<https://docs.hostinger.com/node.js/overview> e
<https://docs.hostinger.com/node.js/build-settings>, consultadas em
2026-12-12): todos os planos Web Hosting e Cloud hospedam apps Node.js como
**Web Apps** no hPanel; cada app conta como um site do plano; Next.js e
NestJS são suportados; Node 18/20/22/24 (22 LTS é o padrão); deploy por
GitHub/GitLab, arquivo `.zip`/`.tar`/`.tar.gz`/`.tgz` ou conector; processos
rodam sob demanda e reiniciam na requisição seguinte; há rollback instantâneo
entre deployments.

## Decisão: dois Web Apps

O código já é dois projetos com `package.json` próprios, e cada Web App do
painel roda um processo. A menor mudança segura é:

| App | Endereço | Framework |
| --- | --- | --- |
| Frontend | `https://sistema.exemplo.com` (escolhido por Sudo) | Next.js |
| API | `https://api.exemplo.com` (**a confirmar por Sudo**) | NestJS |

Não foi criado servidor customizado juntando Next e Nest num processo só:
isso misturaria builds e aumentaria o risco sem benefício no MVP.

Compatibilidade já presente no código, conferida localmente:

- API escuta `PORT` do ambiente (sem porta fixa em produção) e valida o
  ambiente na inicialização.
- `npm run build` do backend é `prisma generate && nest build`, para o
  cliente Prisma existir no build do painel. `prisma generate` não conecta
  ao banco.
- CORS é allowlist exata com credenciais, sem `*`.
- Cookie de refresh `HttpOnly`, seguro em produção, `SameSite=lax` por
  padrão. `sistema.exemplo.com` e `api.exemplo.com` são o mesmo site
  (mesmo domínio registrável), então `lax` é o valor correto; não usar
  `none`.
- Frontend lê `NEXT_PUBLIC_API_URL` no build. Trocar a URL da API exige novo
  build do frontend.

## Pacotes de código preparados no PC

Em `C:\Users\kali2\Desktop\BioFlovit\deploy\`:

- `bioflovit-api.zip` — conteúdo de `backend/` com `package.json` na raiz do
  zip, sem `node_modules`, sem `dist`, sem `.env` real.
- `bioflovit-frontend.zip` — conteúdo de `frontend/` com `package.json` na
  raiz do zip, sem `node_modules`, sem `.next`, sem `.env` real.

São arquivos-fonte para o fluxo de upload de arquivo do hPanel; a Hostinger
instala dependências e compila lá. Se o código mudar, gerar os zips de novo.

## Passo a passo no hPanel (somente após autorização expressa)

### 0. Antes de criar qualquer coisa

1. Sudo confirma o subdomínio da API (`api.exemplo.com` ou outro).
2. Confirmar no plano a quota de conexões MySQL e quantos sites/Web Apps
   ainda cabem. O erro antigo de quota de conexões nunca foi confirmado como
   resolvido.
3. Confirmar que o fluxo **Web Apps** aparece de fato neste Premium. A
   documentação diz que sim; o painel real é a autoridade.
4. Confirmar como executar comandos no app implantado (SSH do plano
   alcançando a raiz do app, com Node 22), porque migration e seed precisam
   disso. Não presumir caminho de arquivos.

### 1. Banco MySQL novo

Criar banco e usuário **novos** e exclusivos do BioFlovit no hPanel. Guardar
a senha só no cofre/painel, nunca em chat, código ou documento. Anotar host,
banco e usuário para montar `DATABASE_URL` no painel, com
`connection_limit` baixo e compatível com a quota confirmada.

Criar o banco vazio não autoriza migration. Migration e seed são uma
autorização separada e expressa de Sudo.

### 2. Web App da API (NestJS)

1. Criar Web App no subdomínio da API, a partir de `bioflovit-api.zip`.
2. Configurações: framework **NestJS**, Node **22**, runtime Node.js,
   root directory vazio ou `/`, build script `build`, output directory
   `dist`, entry file **`main.js`** (relativo ao output; `dist/main.js`
   apontaria para `dist/dist/main.js` e falharia), package manager npm.
3. Definir as variáveis de ambiente **antes** do primeiro build (só nomes
   aqui; valores só no painel):
   `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (aleatório, 32+
   caracteres), `JWT_ACCESS_TTL_SECONDS`, `REFRESH_TTL_DAYS`,
   `CORS_ORIGINS=https://sistema.exemplo.com`, `COOKIE_SECURE=true`,
   `COOKIE_SAME_SITE=lax`, `TRUST_PROXY` (true somente se confirmado o
   proxy gerenciado à frente do app), `BODY_LIMIT_BYTES`,
   `WEBHOOK_BODY_LIMIT_BYTES`, `YAMPI_WEBHOOK_SECRET`, `YAMPI_TIMEZONE`,
   `YAMPI_API_BASE_URL` e, somente se for usar a resolução de cupom,
   `YAMPI_ALIAS`, `YAMPI_USER_TOKEN`, `YAMPI_USER_SECRET_KEY` (os três ou
   nenhum). Não definir `PORT` à mão se o painel a injeta; se o painel não
   injetar, usar a porta que ele indicar.
4. Não considerar a API pronta só porque compilou: sem migration autorizada,
   login e dados não funcionam. `GET /api/v1/health` é liveness sem banco e
   não prova MySQL.

### 3. Migration e seed (autorização expressa separada)

Somente depois de Sudo autorizar, com banco novo, quota confirmada e
responsável definido:

1. Backup/registro do estado inicial e janela definida.
2. Na raiz do app da API, com as variáveis do painel:
   `npm run db:migrate:deploy` (migration versionada; nunca `db push` em
   produção).
3. Seed do primeiro admin com `ADMIN_NAME`, `ADMIN_EMAIL` e
   `ADMIN_PASSWORD` definidos temporariamente: `npm run db:seed`.
4. Remover `ADMIN_PASSWORD` do ambiente logo depois.
5. Conferir `GET https://api.exemplo.com/api/v1/health` e logs sem
   segredos.

### 4. Web App do frontend (Next.js)

1. Criar Web App em `sistema.exemplo.com`, a partir de
   `bioflovit-frontend.zip`.
2. Configurações: framework **Next.js**, Node **22**, runtime Node.js,
   root directory vazio ou `/`, build script `build`, output `.next`, sem
   entry file (o painel inicia o servidor Next), package manager npm.
3. Antes do build: `NEXT_PUBLIC_API_URL=https://api.exemplo.com/api/v1`
   (ajustar se o subdomínio da API for outro). É embutida no build.

### 5. HTTPS e validação

1. Certificado HTTPS ativo nos dois subdomínios antes de login real.
2. Validar login, refresh, logout, os três painéis e isolamento por papel
   com usuários de teste antes de dados reais.
3. Conferir no navegador que o cookie de refresh é `HttpOnly`, seguro e
   restrito à API, e que não há erro de CORS.

### 6. Yampi

1. Webhook de pedidos apontando para
   `https://api.exemplo.com/api/v1/webhooks/yampi`, com o mesmo segredo
   HMAC definido em `YAMPI_WEBHOOK_SECRET` no painel.
2. Homologar com cupom manual e pedido controlado conforme
   [`YAMPI.md`](YAMPI.md): HMAC, idempotência, evento fora de ordem,
   pendente/pago/cancelado e totais. Nunca desligar a validação HMAC.
3. Cupons continuam criados manualmente na Yampi e registrados no BioFlovit.

### 7. Rollback

- App: usar o rollback instantâneo de deployment do hPanel para a versão
  anterior conhecida, lembrando que a URL da API está embutida no build do
  frontend.
- Banco: migration não tem “down” automático. Parar escritas, preservar
  logs e decidir entre migration corretiva e restauração de backup testado.
- Webhook incorreto: pausar o destino na Yampi e reconciliar depois; nunca
  aceitar evento sem HMAC.

## Checklist curto do que falta de Sudo

- [ ] Confirmar o subdomínio da API (`api.exemplo.com`?).
- [ ] Confirmar no hPanel: Web Apps disponível neste Premium, sites livres
      no plano e quota de conexões MySQL.
- [ ] Autorizar expressamente criar subdomínios/Web Apps e o banco novo.
- [ ] Definir segredos somente no painel/cofre (banco, JWT, Yampi, admin).
- [ ] Autorizar expressamente, em separado, migration e seed de produção.
- [ ] Acesso ou execução guiada no hPanel/SSH; senhas nunca pelo chat.
- [ ] Homologação Yampi com cupom e pedido controlados.

## Não testado

MySQL/Hostinger reais, migration aplicada, seed, API conectada, ponta a
ponta, CORS/cookie entre os subdomínios reais, Yampi real e o próprio fluxo
Web Apps deste plano. Os resultados locais estão em
[`STATUS-VERIFICACAO.md`](STATUS-VERIFICACAO.md).
