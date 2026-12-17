'use strict';

/**
 * Seed dos administradores em JavaScript puro (CommonJS), sem ts-node.
 *
 * Uso na raiz do app, com as variáveis no arquivo de ambiente do painel:
 *
 *   node --env-file=config/.env scripts/seed.js
 *
 * Lê ADMIN_NAME/ADMIN_EMAIL/ADMIN_PASSWORD e, se presentes,
 * ADMIN2_NAME/ADMIN2_EMAIL/ADMIN2_PASSWORD. Idempotente e conservador,
 * igual ao prisma/seed.ts: se o e-mail já é de um admin, não mexe em nada
 * (em especial, não redefine a senha); se é de outro papel, para com erro.
 * Não há cadastro público no BioFlovit — este script é a porta de entrada
 * dos primeiros usuários.
 *
 * Log só com o e-mail criado/existente; nunca senha nem hash.
 */

// Dependências mínimas, sem build: crypto nativo (salt), Prisma Client
// (acesso ao MySQL via DATABASE_URL do ambiente) e hash-wasm (Argon2id em
// WebAssembly — o binário nativo do argon2 não roda no servidor de
// hospedagem por incompatibilidade de glibc).
const { randomBytes } = require('crypto');
const { PrismaClient } = require('@prisma/client');
const { argon2id } = require('hash-wasm');

// Mesmos parâmetros de src/auth/password.ts (Argon2id OWASP, hash-wasm).
const ARGON2_OPTIONS = {
  parallelism: 1,
  iterations: 2,
  memorySize: 19456, // KiB (= 19 MiB)
  hashLength: 32,
  outputType: 'encoded', // PHC: $argon2id$v=19$m=19456,t=2,p=1$...
};

// Gera o hash Argon2id com salt aleatório de 16 bytes, no formato PHC
// codificado — o mesmo que o login da API sabe verificar. A senha pura
// nunca é gravada nem logada.
function hashPassword(password) {
  return argon2id({ password, salt: randomBytes(16), ...ARGON2_OPTIONS });
}

// Lê e valida um administrador do ambiente pelo prefixo (ADMIN ou ADMIN2):
// <prefixo>_NAME, <prefixo>_EMAIL e <prefixo>_PASSWORD. Nome é normalizado
// (espaços), e-mail vira minúsculo e precisa ter formato válido, senha
// precisa ter de 10 a 128 caracteres. Prefixo opcional totalmente ausente
// devolve null (segundo admin é opcional); prefixo pela metade é erro,
// para não criar admin com dado faltando. Valores nunca vão ao log.
function readAdmin(prefix, required) {
  const name = (process.env[`${prefix}_NAME`] || '').trim().replace(/\s+/g, ' ');
  const email = (process.env[`${prefix}_EMAIL`] || '').trim().toLowerCase();
  const password = process.env[`${prefix}_PASSWORD`] || '';

  if (!name && !email && !password) {
    if (required) {
      throw new Error(
        `${prefix}_NAME, ${prefix}_EMAIL e ${prefix}_PASSWORD são obrigatórias para o seed do administrador`,
      );
    }
    return null;
  }
  if (!name) {
    throw new Error(`${prefix}_NAME é obrigatória para o seed do administrador`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`${prefix}_EMAIL inválido`);
  }
  if (password.length < 10 || password.length > 128) {
    throw new Error(`${prefix}_PASSWORD deve ter de 10 a 128 caracteres`);
  }
  return { name, email, password };
}

// Cria um admin de forma idempotente e conservadora: procura pelo e-mail;
// se já existe como ADMIN, não altera nada (rodar de novo é seguro e não
// redefine senha); se existe com outro papel, aborta com erro em vez de
// promover alguém silenciosamente. Só cria quando o e-mail é novo.
async function seedAdmin(prisma, admin) {
  const existing = await prisma.user.findUnique({
    where: { email: admin.email },
  });
  if (existing) {
    if (existing.role !== 'ADMIN') {
      throw new Error(
        `Já existe um usuário ${existing.role} com o e-mail ${admin.email}; seed interrompido`,
      );
    }
    console.log(`Administrador já existe, nada foi alterado: ${admin.email}`);
    return;
  }

  const passwordHash = await hashPassword(admin.password);
  const created = await prisma.user.create({
    data: {
      name: admin.name,
      email: admin.email,
      passwordHash,
      role: 'ADMIN',
    },
    select: { id: true, email: true },
  });
  console.log(`Administrador criado: ${created.email} (${created.id})`);
}

// Fluxo: valida ADMIN (obrigatório) e ADMIN2 (opcional) ANTES de abrir o
// banco, cria cada um em sequência e sempre desconecta no finally.
// Saída: uma linha por admin (criado ou já existente, só e-mail/ID);
// erro encerra com código de saída 1 para o operador perceber.
async function main() {
  const admins = [readAdmin('ADMIN', true), readAdmin('ADMIN2', false)].filter(
    Boolean,
  );
  const prisma = new PrismaClient();
  try {
    for (const admin of admins) {
      await seedAdmin(prisma, admin);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
