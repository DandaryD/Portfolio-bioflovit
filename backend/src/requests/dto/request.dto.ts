/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/requests/dto/request.dto.ts
 * ------------------------------------------------------------
 * DTOs de entrada das rotas de solicitações.
 *
 * Papel no sistema: filtros da listagem, criação (campos dos dois tipos no
 * mesmo DTO, com limites de tamanho/quantidade/valor) e revisão do admin.
 * A exigência de campo por tipo é do service, que responde erro claro por
 * campo faltante; aqui ficam formato, faixa e tamanho de cada campo.
 *
 * Dinheiro da bolsa viaja em centavos inteiros (requestedAmountCents):
 * float não representa centavo com exatidão e não entra neste fluxo.
 * ============================================================
 */

import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ProfessionalRequestStatus, ProfessionalRequestType } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { Trimmed } from '../../common/dto/transforms';

/**
 * Listagem: paginação/busca padrão + filtros opcionais de tipo (SAMPLE ou
 * CONGRESS) e status (PENDING, APPROVED, REJECTED ou FULFILLED).
 */
export class ListRequestsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ProfessionalRequestType, { message: 'type deve ser SAMPLE ou CONGRESS' })
  type?: ProfessionalRequestType;

  @IsOptional()
  @IsEnum(ProfessionalRequestStatus, {
    message: 'status deve ser PENDING, APPROVED, REJECTED ou FULFILLED',
  })
  status?: ProfessionalRequestStatus;
}

/**
 * Campos dos dois tipos no mesmo DTO; a exigência por tipo (amostra exige
 * produto/quantidade, congresso exige evento/data/valor) é regra do
 * serviço, que responde erro claro por campo faltante.
 */
/**
 * Criação: type obrigatório e os campos de amostra/bolsa opcionais no DTO,
 * cada um com sua faixa (quantidade de 1 a 10000, valor de 1 centavo ao
 * teto suportado, textos aparados com tamanho máximo). Quem exige o campo
 * certo para o tipo escolhido é o RequestsService.
 */
export class CreateRequestDto {
  @IsEnum(ProfessionalRequestType, { message: 'type deve ser SAMPLE ou CONGRESS' })
  type!: ProfessionalRequestType;

  // SAMPLE
  @IsOptional()
  @Trimmed()
  @IsString()
  @MinLength(2, { message: 'Informe o produto da amostra' })
  @MaxLength(200)
  productName?: string;

  @IsOptional()
  @IsInt({ message: 'quantity deve ser um número inteiro' })
  @Min(1, { message: 'quantity deve ser no mínimo 1' })
  @Max(10000, { message: 'quantity deve ser no máximo 10000' })
  quantity?: number;

  @IsOptional()
  @Trimmed()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  // CONGRESS
  @IsOptional()
  @Trimmed()
  @IsString()
  @MinLength(2, { message: 'Informe o nome do congresso ou evento' })
  @MaxLength(200)
  eventName?: string;

  @IsOptional()
  @Trimmed()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'eventDate deve ser uma data no formato AAAA-MM-DD',
  })
  eventDate?: string;

  @IsOptional()
  @Trimmed()
  @IsString()
  @MaxLength(200)
  eventLocation?: string;

  /** Centavos inteiros: dinheiro nunca viaja como float. */
  @IsOptional()
  @IsInt({ message: 'requestedAmountCents deve ser um número inteiro de centavos' })
  @Min(1, { message: 'requestedAmountCents deve ser maior que zero' })
  @Max(100_000_000, { message: 'requestedAmountCents acima do limite suportado' })
  requestedAmountCents?: number;

  @IsOptional()
  @Trimmed()
  @IsString()
  @MaxLength(2000)
  justification?: string;
}

/**
 * Revisão do admin: novo status e nota opcional de até 1000 caracteres. O
 * enum aceita também PENDING no formato, mas a máquina de estados do
 * service recusa voltar para pendente.
 */
export class ReviewRequestDto {
  @IsEnum(ProfessionalRequestStatus, {
    message: 'status deve ser APPROVED, REJECTED ou FULFILLED',
  })
  status!: ProfessionalRequestStatus;

  @IsOptional()
  @Trimmed()
  @IsString()
  @MaxLength(1000)
  reviewNote?: string;
}
