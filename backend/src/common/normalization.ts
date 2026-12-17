/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/common/normalization.ts
 * ------------------------------------------------------------
 * Normalização e validação primitiva de entradas recorrentes.
 *
 * Papel no sistema: um único lugar decide o que é "o mesmo" e-mail, nome,
 * UF, registro profissional, WhatsApp, código de cupom e ID da Yampi. DTOs
 * transformam com estas funções antes de validar, e services gravam o valor
 * já normalizado — assim a unicidade do banco compara coisas comparáveis
 * (ex.: e-mail com maiúsculas não vira uma segunda conta).
 *
 * Também concentra a conversão segura do ID externo da Yampi: ele viaja
 * como string na API (número JSON perderia precisão) e vira BigInt no banco.
 * ============================================================
 */

import { BadRequestException } from '@nestjs/common';

/**
 * Normalização de entrada. Um único lugar decide o que é "o mesmo" e-mail,
 * cupom, registro profissional ou WhatsApp — se cada service decidisse por
 * si, a unicidade do banco viraria decoração.
 */

/** As 27 UFs aceitas no registro profissional, em ordem alfabética de sigla. */
export const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
] as const;

/**
 * Nome: apara as pontas e colapsa espaços internos repetidos. normalizeEmail
 * apara e baixa para minúsculas; normalizeState apara e sobe para maiúsculas;
 * isBrazilianState confere a UF normalizada contra a lista oficial acima.
 */
export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizeState(value: string): string {
  return value.trim().toUpperCase();
}

export function isBrazilianState(value: string): boolean {
  return (BRAZILIAN_STATES as readonly string[]).includes(
    normalizeState(value),
  );
}

/**
 * Registro profissional: "123.456", "123 456" e "123456" são o mesmo
 * registro. Mantém letras, dígitos, hífen e barra (conselhos usam sufixos),
 * em maiúsculas.
 */
export function normalizeRegistrationNumber(value: string): string {
  return value.trim().toUpperCase().replace(/[\s.]+/g, '');
}

/**
 * WhatsApp em dígitos com código do país. Número brasileiro digitado sem o
 * 55 (10 ou 11 dígitos, com DDD) ganha o 55; o resto é aceito como
 * internacional, de 12 a 15 dígitos (limite do E.164).
 */
/**
 * WhatsApp guardado só com dígitos e código do país, pronto para montar o
 * link de conversa (wa.me) no painel do admin. Aceita o número como a pessoa
 * digita: com máscara, com 00 na frente ou brasileiro sem o 55.
 */
export function normalizeWhatsapp(value: string): string {
  let digits = value.replace(/\D/g, '');
  // Discagem internacional digitada como 0055... ou 0 + DDD.
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }
  return digits;
}

/**
 * Valida o WhatsApp já normalizado: 12 a 15 dígitos (faixa do padrão E.164)
 * sem zero inicial. A mesma regra aparece no DTO, via expressão regular.
 */
export function isValidWhatsapp(value: string): boolean {
  const digits = normalizeWhatsapp(value);
  return /^\d{12,15}$/.test(digits) && !digits.startsWith('0');
}

/** Código de cupom Yampi: 3 a 40 caracteres, sem espaços, em maiúsculas. */
/**
 * Código do cupom como criado na Yampi, normalizado para maiúsculas sem
 * espaços nas pontas. isValidCouponCode exige de 3 a 40 caracteres sem
 * espaço interno — o código é identificador, não texto livre.
 */
export function normalizeCouponCode(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidCouponCode(value: string): boolean {
  return /^\S{3,40}$/.test(normalizeCouponCode(value));
}

/** Teto do BIGINT assinado do MySQL: ID da Yampi acima disso não cabe no banco. */
const MAX_BIGINT = 9_223_372_036_854_775_807n; // BIGINT assinado do MySQL

/**
 * ID externo da Yampi, recebido como string na API para não perder precisão
 * em JavaScript, convertido para o BigInt do banco.
 */
/**
 * Converte o ID da Yampi (string de dígitos positivos) para BigInt, lançando
 * 400 com o nome do campo se vier malformado ou acima do BIGINT. Usado para
 * o promocode_id do cupom ao registrar/editar e no cadastro do profissional.
 */
export function parseYampiId(value: string, field = 'yampiPromocodeId'): bigint {
  const trimmed = value.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    throw new BadRequestException(
      `${field} deve ser um número inteiro positivo, como string`,
    );
  }
  const parsed = BigInt(trimmed);
  if (parsed > MAX_BIGINT) {
    throw new BadRequestException(`${field} está fora do intervalo suportado`);
  }
  return parsed;
}

/** Versão booleana da mesma conferência, para validar sem lançar exceção. */
export function isValidYampiId(value: string): boolean {
  return /^[1-9]\d*$/.test(value.trim()) && BigInt(value.trim()) <= MAX_BIGINT;
}
