/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/common/dto/transforms.ts
 * ------------------------------------------------------------
 * Transformações de DTO aplicadas antes da validação.
 *
 * Papel no sistema: adapta o que chega por HTTP (JSON e query string, onde
 * tudo é texto) ao que os DTOs validam e os services gravam. Normalizações
 * de texto delegam para common/normalization.ts; conversões de query
 * (inteiro, booleano, busca opcional) são conservadoras: valor fora do
 * formato esperado passa intacto e reprova no validador, em vez de ser
 * convertido na marra para algo que o cliente não pediu.
 * ============================================================
 */

import { Transform } from 'class-transformer';
import {
  normalizeCouponCode,
  normalizeEmail,
  normalizeName,
  normalizeRegistrationNumber,
  normalizeState,
  normalizeWhatsapp,
} from '../normalization';

/**
 * Transformações de DTO. A normalização acontece antes da validação, para o
 * validador julgar o valor que de fato será gravado.
 */
/**
 * Fábrica dos transformadores de texto: só transforma se o valor for string;
 * número, objeto ou null seguem intactos para o validador reprovar com a
 * mensagem certa, em vez de quebrar aqui dentro.
 */
function stringTransform(fn: (value: string) => string) {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? fn(value) : value,
  );
}

/**
 * Atalhos nomeados usados nos campos dos DTOs: nome, e-mail, UF, número de
 * registro, WhatsApp e código de cupom normalizados; Trimmed só apara.
 */
export const TrimmedName = () => stringTransform(normalizeName);
export const NormalizedEmail = () => stringTransform(normalizeEmail);
export const NormalizedState = () => stringTransform(normalizeState);
export const NormalizedRegistrationNumber = () =>
  stringTransform(normalizeRegistrationNumber);
export const NormalizedWhatsapp = () => stringTransform(normalizeWhatsapp);
export const NormalizedCouponCode = () => stringTransform(normalizeCouponCode);
export const Trimmed = () => stringTransform((value) => value.trim());

/** Query string só tem texto: "2" vira 2; "abc" continua texto e reprova. */
export const QueryInteger = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
      return Number(value.trim());
    }
    return value;
  });

/** "true"/"false" viram boolean; qualquer outra coisa reprova em @IsBoolean. */
export const QueryBoolean = () =>
  Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    return value;
  });

/** Busca vazia é ausência de busca, não filtro por string vazia. */
export const OptionalSearch = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  });
