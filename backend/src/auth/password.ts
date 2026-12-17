/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/auth/password.ts
 * ------------------------------------------------------------
 * Hash e verificação de senhas com Argon2id.
 *
 * Papel no sistema: único lugar que sabe como senha vira hash e como hash é
 * conferido — login, troca de senha e criação de usuários passam por aqui.
 * Argon2id é o algoritmo recomendado para senhas (resistente a GPU e a
 * ataques de canal lateral), com salt aleatório por senha e parâmetros
 * gravados no próprio hash (formato PHC), o que permite endurecer os
 * parâmetros no futuro sem invalidar senhas existentes.
 *
 * A implementação é WebAssembly (hash-wasm), sem binário nativo, para o
 * processo subir também em hospedagem compartilhada com glibc antiga.
 * Senha crua nunca é gravada, logada ou devolvida.
 * ============================================================
 */

import { argon2id, argon2Verify } from 'hash-wasm';
import { randomBytes } from 'crypto';

/**
 * Argon2id com parâmetros OWASP (m=19 MiB, t=2, p=1) — acima do mínimo
 * recomendado e leve o bastante para hospedagem compartilhada. Os parâmetros
 * ficam gravados no próprio hash (formato PHC `$argon2id$...`), então
 * aumentá-los depois não invalida senhas existentes.
 *
 * Implementação em WebAssembly (hash-wasm), sem binário nativo: o prebuild
 * da lib `argon2` exigia GLIBC_2.34 e o processo não subia no servidor da
 * Hostinger (glibc antiga). O formato PHC é o mesmo, então hashes gerados
 * pela lib nativa continuam verificáveis aqui e vice-versa.
 */
/**
 * Parâmetros do Argon2id: 19 MiB de memória, 2 iterações, paralelismo 1,
 * hash de 32 bytes, saída codificada em PHC. Equilíbrio deliberado entre
 * custo para quem tenta força bruta e leveza para o servidor.
 */
const OPTIONS = {
  parallelism: 1,
  iterations: 2,
  memorySize: 19_456, // KiB (= 19 MiB)
  hashLength: 32,
  outputType: 'encoded',
} as const;

/**
 * Gera o hash de uma senha nova, com salt aleatório de 16 bytes.
 * Entrada: senha crua já validada pelo DTO. Saída: string PHC para gravar.
 */
export function hashPassword(password: string): Promise<string> {
  return argon2id({ password, salt: randomBytes(16), ...OPTIONS });
}

/**
 * Confere a senha contra o hash gravado, usando os parâmetros embutidos no
 * próprio hash. Hash malformado ou incompatível devolve false (nunca lança):
 * para o login, isso é só "credencial inválida".
 */
export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  try {
    return await argon2Verify({ password, hash: passwordHash });
  } catch {
    return false;
  }
}

/**
 * Cache do hash descartável usado contra enumeração de e-mails no login:
 * gerado uma vez por processo, sob demanda, e reutilizado.
 */
let dummyHash: Promise<string> | null = null;

/**
 * Hash de uma senha aleatória descartada. O login verifica contra ele quando
 * o e-mail não existe, para o tempo de resposta não revelar quais e-mails
 * estão cadastrados.
 */
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(32).toString('base64url'));
  return dummyHash;
}
