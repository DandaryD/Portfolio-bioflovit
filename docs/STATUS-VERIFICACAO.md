# BioFlovit — Status de verificação

Registro de evidência em 2026-12-12. Build isolado não significa integração,
e teste com mock não significa banco ou Yampi real.

## Executado

### Rodada final única (2026-12-12, em sequência, após a conferência de integração)

| Comando | Resultado real |
| --- | --- |
| Backend `npm test` | **4 suítes, 40 testes, todos verdes** (mocks; sem MySQL, sem Yampi). |
| Backend `npm run lint` | Verde, sem avisos. |
| Backend `npm run typecheck` | Verde. |
| Backend `npm run build` | Verde. `DATABASE_URL` fictícia local no ambiente; nenhuma conexão. |
| Frontend `npm test` | **4 arquivos, 33 testes, todos verdes** (sem API nem banco). |
| Frontend `npm run lint` | Verde, sem avisos. |
| Frontend `npm run typecheck` | Verde. |
| Frontend `npm run build` | Verde, **20 rotas** na tabela do Next (19 páginas + `/_not-found`; 3 dinâmicas), sem backend nem banco. |
| `bash -n scripts/*.sh` | Sintaxe verde nos cinco scripts; nenhum foi executado nesta rodada. |

### Instalação e Prisma (etapa anterior, após autorização explícita do usuário)

- Frontend: instalação com `package-lock.json`.
- Backend: o `npm install` comum falhou **duas vezes** no postinstall dos
  engines do Prisma, com `ECONNRESET` no download pelo Node nesta rede.
  Contorno registrado sem maquiagem: `npm install --ignore-scripts`
  (**696 pacotes**, `package-lock.json` gerado) e download por `curl` dos
  três engines oficiais do commit exato do `@prisma/engines-version`
  instalado, para `node_modules/@prisma/engines/`. Em rede normal,
  `npm install` simples é o caminho esperado — mas não foi o que aconteceu
  aqui. Detalhes em [`../backend/README.md`](../backend/README.md).
- `prisma format`, `prisma validate` e `prisma generate` offline, com
  `DATABASE_URL` fictícia local só para validação: verdes, cliente v6.19.3.
- Migration SQL inicial conferida à mão e por nomes contra o schema: 8
  models/tabelas, enums, colunas, tipos, unicidades, índices e FKs nomeados
  coincidem. **Não aplicada.**

### Conferência de integração por leitura de código (2026-12-12)

Comparados os dois lados: todas as rotas/métodos que o frontend chama existem
no backend; base `/api/v1` e porta padrão 3001 dos dois lados; paginação
`{ data, meta }` com `pageSize` até 100; enums de papel, tipo profissional,
tipo de registro e UFs idênticos; cookie de refresh `HttpOnly` em
`/api/v1/auth`, `Authorization: Bearer`, `204` em logout e troca de senha;
envelope de erro `{ statusCode, message, error }`; serialização de dinheiro
e IDs Yampi como strings; campos de requisição/resposta dos três painéis.

Divergências reais encontradas e corrigidas **no frontend**, alinhando os
schemas Zod aos DTOs (a autoridade): código de cupom de 3 a 40 caracteres sem
espaços (era 1–64 com charset próprio); ID Yampi sem zeros à esquerda e
dentro do BIGINT assinado (um teste aceitava ID de 20 dígitos que o backend
rejeita); número de registro com a mesma normalização do backend (era 3–20);
WhatsApp com a mesma normalização do DTO; nome e especialidade até 150 (era
120); senha de login/atual até 128; busca limitada a 150 e status a 80 nos
filtros. Senha mínima de 8 já era igual dos dois lados. As cinco premissas do
frontend (PATCH de profissional, senha mínima, `pageSize=100`, WhatsApp vazio
omitido, entidades serializadas nas respostas) foram conferidas contra os
DTOs/services e estavam alinhadas.

Isto é conferência de código, não uma API no ar: nenhuma rota foi chamada
contra backend, banco ou Yampi reais.

## Não executado / não testado

| Item | Estado |
| --- | --- |
| MySQL/MariaDB/Hostinger | Nenhuma conexão. Quota de conexões ainda não confirmada como resolvida. |
| Migration aplicada / `db push` | Nenhuma. SQL só preparado e conferido à mão. |
| Seed | Não executado. |
| Consultas Prisma reais | Nenhuma; testes usam mocks. |
| API conectada ao banco | Nunca inicializada. |
| Yampi real | Sem credenciais reais, `resolve` real, webhook real, HMAC real ou pedido real. |
| CORS/cookie em produção | Não testados entre domínios reais. |
| Ponta a ponta | Não testado no navegador com API, banco e dados reais. |
| Implantação | Nada implantado. |

Nenhum outro resultado deve ser inferido desta tabela.

## Próxima sequência, após autorização própria de banco

1. Confirmar quota de conexões da Hostinger e ambiente descartável.
2. Banco descartável autorizado, migration versionada e seed fictício.
3. API + frontend, isolamento por papel, CORS/cookie.
4. Homologação Yampi conforme [`YAMPI.md`](YAMPI.md).
5. Só então decidir produção, backup e janela.

Atualizar este arquivo somente com resultados observados.
