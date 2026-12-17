/**
 * Seed do primeiro administrador, parametrizado por ambiente.
 *
 * NÃO executado nesta etapa: depende do MySQL, cuja quota de conexões na
 * Hostinger ainda não foi confirmada como resolvida. Rodar só depois da
 * autorização, com a migration aplicada:
 *
 *   ADMIN_NAME=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run db:seed
 *
 * Idempotente e conservador: se o e-mail já é de um admin, não mexe em nada
 * (em especial, não redefine a senha); se é de outro papel, para com erro.
 * Não há cadastro público no BioFlovit — este script é a única porta de
 * entrada do primeiro usuário.
 */
// Prisma Client (banco via DATABASE_URL do ambiente) e a MESMA função de
// hash da API, para o admin criado aqui conseguir logar sem conversão.
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/auth/password';

// Cliente único do processo; desconectado no finally ao final.
const prisma = new PrismaClient();

// Lê variável obrigatória do ambiente (ADMIN_NAME, ADMIN_EMAIL) já
// aparada; ausente ou vazia aborta nomeando a variável, sem ecoar valor.
function required(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) {
    throw new Error(`${key} é obrigatória para o seed do administrador`);
  }
  return value;
}

// Fluxo do seed: normaliza nome (espaços) e e-mail (minúsculo), valida
// formato do e-mail e tamanho da senha (ADMIN_PASSWORD, 10 a 128
// caracteres), e só então consulta o banco. Idempotência: e-mail já admin
// não altera nada (nem a senha); e-mail de outro papel aborta; e-mail novo
// cria o ADMIN com hash Argon2id. Saída: uma linha com e-mail/ID criado ou
// aviso de que já existia — nunca senha nem hash.
async function main(): Promise<void> {
  const name = required('ADMIN_NAME').replace(/\s+/g, ' ');
  const email = required('ADMIN_EMAIL').toLowerCase();
  const password = process.env['ADMIN_PASSWORD'] ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('ADMIN_EMAIL inválido');
  }
  if (password.length < 10 || password.length > 128) {
    throw new Error('ADMIN_PASSWORD deve ter de 10 a 128 caracteres');
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.role !== 'ADMIN') {
      throw new Error(
        `Já existe um usuário ${existing.role} com este e-mail; seed interrompido`,
      );
    }
    console.log('Administrador já existe; nada foi alterado.');
    return;
  }

  // Mesma função/parâmetros de src/auth/password.ts (Argon2id via hash-wasm).
  const passwordHash = await hashPassword(password);
  const admin = await prisma.user.create({
    data: { name, email, passwordHash, role: 'ADMIN' },
    select: { id: true, email: true },
  });
  console.log(`Administrador criado: ${admin.email} (${admin.id})`);
}

// Execução com tratamento uniforme: erro vira mensagem + código de saída
// 1; a conexão é sempre fechada, tenha dado certo ou não.
main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
