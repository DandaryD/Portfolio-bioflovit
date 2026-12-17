# BioFlovit — Segurança

Desenho de segurança do MVP, conforme [`ARQUITETURA.md`](ARQUITETURA.md).
Registro honesto: frontend e backend foram verificados isoladamente, sem
banco; a API nunca subiu conectada, e CORS/cookie em produção, banco e
Yampi reais não foram testados. Este documento não é um atestado de auditoria.

## Autenticação e sessões

- Senhas com **Argon2id**; senha pura nunca é persistida ou logada.
- Access token JWT curto (`JWT_ACCESS_TTL_SECONDS=900` no exemplo), enviado
  como Bearer e mantido somente em memória no frontend — nunca em
  `localStorage`, `sessionStorage` ou cookie acessível a JavaScript.
- Refresh token aleatório e rotativo em cookie `HttpOnly`, com hash SHA-256 no
  banco, expiração (`REFRESH_TTL_DAYS=7` no exemplo) e revogação.
- Logout revoga a sessão de refresh. Troca de senha revoga sessões de refresh
  e o frontend volta ao login.
- Ao abrir, o frontend tenta refresh silencioso. Em `401`, faz um refresh
  compartilhado entre requisições concorrentes e repete a requisição uma vez;
  sem laço de retry.
- Não há cadastro público. O primeiro admin virá de seed parametrizado, em
  etapa autorizada; depois, remover a senha inicial do ambiente.
- Mensagens de erro não devem revelar se uma credencial específica existe,
  nem vazar hash, token ou segredo.

## Autorização por papel e propriedade

Papéis: `ADMIN`, `REPRESENTATIVE`, `PROFESSIONAL`.

- Guards de autenticação e papel no backend; autorização de propriedade
  repetida nos services e escopo aplicado nas consultas.
- Admin opera todos os cadastros, cupons e pedidos; dashboard só com
  profissionais cadastrados e total vendido.
- Representante vê somente seus profissionais, cupons e pedidos, cadastra
  profissional vinculado a si e não transfere profissional.
- Profissional vê somente o próprio perfil, cupons, pedidos e total.
- Proteção de rota no frontend é navegação, não controle de acesso.
- Sem exclusão física de representantes, profissionais, cupons ou pedidos no
  MVP: desativação preserva histórico.

Testes reais de isolamento entre dois representantes e dois profissionais
continuam pendentes de API e banco autorizados.

## Validação e superfície HTTP

- DTOs estritos, rejeição de campos desconhecidos e normalização de e-mail,
  código de cupom e UF.
- Helmet, limite de corpo JSON e limite próprio do webhook.
- Rate limit geral e limite mais severo no login.
- `TRUST_PROXY=true` somente atrás de proxy reverso confiável; sem proxy,
  `X-Forwarded-For` é forjável e não deve alimentar rate limit.
- Webhook Yampi validado por HMAC-SHA256 sobre bytes brutos, em tempo
  constante, antes do processamento. Sem segredo, nenhum evento é aceito.
- Erros e logs sem senha, `DATABASE_URL`, JWT, cookie, segredo HMAC ou
  credenciais Yampi.

## CORS e cookies

- `CORS_ORIGINS` é allowlist explícita, separada por vírgula, sem `*`.
- Como o frontend usa `credentials: "include"`, o backend precisa permitir
  exatamente a origem do frontend, com credenciais.
- Em produção, frontend e API em HTTPS e `COOKIE_SECURE=true`.
- `COOKIE_SAME_SITE=lax` é o exemplo; domínios reais podem exigir decisão
  diferente, que deve ser testada — não presumida. Cookie de refresh continua
  `HttpOnly` em qualquer caso.
- `NEXT_PUBLIC_API_URL` é pública por definição e embutida no build: nunca
  colocar segredo em variável `NEXT_PUBLIC_*`.

CORS/cookie entre domínios reais ainda não foram testados.

## Segredos

Segredos somente por variáveis de ambiente do servidor ou cofre do ambiente:

- `DATABASE_URL`;
- `JWT_SECRET` aleatório, mínimo de 32 caracteres;
- `YAMPI_WEBHOOK_SECRET`, `YAMPI_USER_TOKEN`, `YAMPI_USER_SECRET_KEY`;
- `ADMIN_PASSWORD` do seed futuro.

Práticas obrigatórias:

- `.env.example` sem valores reais;
- segredos diferentes por ambiente;
- rotação imediata se um segredo vazar, com invalidação de sessões quando
  aplicável;
- nunca imprimir `DATABASE_URL` em script ou log;
- credenciais Yampi somente no backend.

## LGPD e minimização

O BioFlovit trata dados cadastrais de representantes e profissionais porque
eles são necessários ao vínculo e ao acesso. Para pedidos, não precisa de
dados do comprador:

- não persistir CPF, endereço, telefone, token de cliente ou payload bruto;
- guardar em `WebhookEvent` somente pedido, itens, status e cupom necessários
  à auditoria;
- não criar pacientes, prontuários, chat ou telemedicina neste MVP;
- restringir cada papel ao próprio escopo;
- definir, antes da produção, responsáveis, retenção, backup, processo de
  correção/exclusão aplicável e resposta a incidente. Isso é decisão
  operacional/jurídica pendente, não algo que o código prove sozinho.

WhatsApp de profissional/representante é dado pessoal: exibir somente a quem
tem escopo para o cadastro e nunca usar como identificador público.

## O que nunca commitar

- `backend/.env`, `frontend/.env.local` ou qualquer `.env` real;
- senhas, hashes exportados, JWTs, cookies, tokens e chaves;
- `DATABASE_URL` real, credenciais Hostinger ou Yampi;
- dumps/backups de banco e payloads reais de webhook;
- certificados e chaves privadas;
- dados reais de profissionais, representantes ou compradores em testes,
  exemplos e capturas;
- `node_modules` e saídas de build como se fossem código-fonte.

Se algo disso entrar no histórico, apagar o arquivo não basta: rotacionar o
segredo e tratar o histórico conforme o processo do repositório.

## Pendências de segurança

Testes de autorização com banco descartável, HMAC real da Yampi,
CORS/cookie em HTTPS, revisão de dependências dos lockfiles, retenção/backup
e teste de ponta a ponta. Nenhum
desses itens deve ser marcado como feito sem evidência.
