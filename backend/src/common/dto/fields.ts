/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/common/dto/fields.ts
 * ------------------------------------------------------------
 * Campos de DTO reutilizáveis, com a mesma regra em todos os cadastros.
 *
 * Papel no sistema: cada função devolve o conjunto de decorators
 * (transformação de normalização + validação) de um campo recorrente —
 * nome, e-mail, senha, WhatsApp, especialidade, registro profissional, UF,
 * código de cupom e ID da Yampi. Assim, representante e profissional, por
 * exemplo, validam e-mail e WhatsApp exatamente do mesmo jeito, e mudar a
 * regra é mudar num lugar só.
 *
 * A normalização roda antes da validação: o validador julga o valor que
 * será gravado, não o texto cru digitado.
 * ============================================================
 */

import { applyDecorators } from '@nestjs/common';
import {
  IsEmail,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { BRAZILIAN_STATES } from '../normalization';
import {
  NormalizedCouponCode,
  NormalizedEmail,
  NormalizedRegistrationNumber,
  NormalizedState,
  NormalizedWhatsapp,
  Trimmed,
  TrimmedName,
} from './transforms';

/** Campos recorrentes, com a mesma regra em todos os DTOs. */

/**
 * Nome de pessoa: 2 a 150 caracteres depois de aparar/colapsar espaços.
 * EmailField: normaliza e exige formato de e-mail, até 254 caracteres.
 * PasswordField: senha de criação entre 8 e 128 caracteres (o hash é
 * Argon2id; o teto evita custo absurdo com senha gigante).
 */
export const NameField = () =>
  applyDecorators(
    TrimmedName(),
    IsString(),
    MinLength(2, { message: 'O nome deve ter pelo menos 2 caracteres' }),
    MaxLength(150, { message: 'O nome deve ter no máximo 150 caracteres' }),
  );

export const EmailField = () =>
  applyDecorators(
    NormalizedEmail(),
    IsEmail({}, { message: 'E-mail inválido' }),
    MaxLength(254),
  );

export const PasswordField = () =>
  applyDecorators(
    IsString(),
    MinLength(8, { message: 'A senha deve ter pelo menos 8 caracteres' }),
    MaxLength(128, { message: 'A senha deve ter no máximo 128 caracteres' }),
  );

/**
 * WhatsApp: normaliza para dígitos com código do país e exige o formato
 * final (12 a 15 dígitos, sem zero inicial). A mensagem orienta a digitar
 * DDD e número, com ou sem o 55 — o formato guardado é problema nosso, não
 * de quem cadastra.
 */
export const WhatsappField = () =>
  applyDecorators(
    NormalizedWhatsapp(),
    IsString(),
    Matches(/^[1-9]\d{11,14}$/, {
      message: 'WhatsApp inválido: informe DDD e número, com ou sem o 55',
    }),
  );

/**
 * Especialidade do profissional: texto aparado de 2 a 150 caracteres.
 * RegistrationNumberField: número do conselho normalizado (maiúsculas, sem
 * pontos/espaços), começando por letra ou dígito e aceitando hífen/barra de
 * sufixo. RegistrationStateField: UF válida da lista brasileira.
 */
export const SpecialtyField = () =>
  applyDecorators(
    Trimmed(),
    IsString(),
    MinLength(2, { message: 'Informe a especialidade' }),
    MaxLength(150),
  );

export const RegistrationNumberField = () =>
  applyDecorators(
    NormalizedRegistrationNumber(),
    IsString(),
    Matches(/^[A-Z0-9][A-Z0-9/-]{0,39}$/, {
      message: 'Número de registro inválido',
    }),
  );

export const RegistrationStateField = () =>
  applyDecorators(
    NormalizedState(),
    IsString(),
    IsIn([...BRAZILIAN_STATES], { message: 'UF do registro inválida' }),
  );

/**
 * Código do cupom criado manualmente na Yampi: maiúsculas, 3 a 40
 * caracteres, sem espaços. É a chave legível; a atribuição de venda usa o
 * promocode_id numérico (YampiIdField), conferido à parte.
 */
export const CouponCodeField = () =>
  applyDecorators(
    NormalizedCouponCode(),
    IsString(),
    Matches(/^\S{3,40}$/, {
      message: 'O código do cupom deve ter de 3 a 40 caracteres, sem espaços',
    }),
  );

/** ID da Yampi como string de dígitos: número JSON perderia precisão. */
export const YampiIdField = () =>
  applyDecorators(
    Trimmed(),
    IsString({ message: 'O ID da Yampi deve ser enviado como string' }),
    Matches(/^[1-9]\d*$/, {
      message: 'O ID da Yampi deve ser um número inteiro positivo',
    }),
    MaxLength(19, { message: 'O ID da Yampi está fora do intervalo suportado' }),
  );
