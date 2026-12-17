/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/orders/dto/order.dto.ts
 * ------------------------------------------------------------
 * DTO de query da listagem de pedidos.
 *
 * Papel no sistema: filtros aceitos em GET /orders além da paginação/busca
 * padrão — status da Yampi, profissional, representante, só pagos e
 * período. Datas aceitam dia puro (AAAA-MM-DD, cobrindo o dia inteiro em
 * UTC no service) ou instante ISO 8601 completo. Filtro inválido reprova
 * aqui com 400, antes de qualquer consulta.
 * ============================================================
 */

import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { QueryBoolean, Trimmed } from '../../common/dto/transforms';

/** Data (2026-12-12) ou instante ISO 8601 completo. */
const DATE_OR_INSTANT =
  /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/**
 * Todos os filtros são opcionais e combináveis (E lógico no service, sempre
 * dentro do escopo do papel). paidOnly convertido de texto da query para
 * booleano; ids validados como UUID; status é texto livre porque o alias
 * quem define é a Yampi, não uma lista nossa que envelheceria.
 */
export class ListOrdersDto extends PaginationQueryDto {
  /** Alias de status da Yampi, por exemplo waiting_payment ou paid. */
  @IsOptional()
  @Trimmed()
  @IsString()
  @MaxLength(80)
  status?: string;

  @IsOptional()
  @IsUUID('all', { message: 'professionalId inválido' })
  professionalId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'representativeId inválido' })
  representativeId?: string;

  @IsOptional()
  @QueryBoolean()
  @IsBoolean({ message: 'paidOnly deve ser true ou false' })
  paidOnly?: boolean;

  @IsOptional()
  @Trimmed()
  @Matches(DATE_OR_INSTANT, { message: 'dateFrom deve ser uma data ISO 8601' })
  dateFrom?: string;

  @IsOptional()
  @Trimmed()
  @Matches(DATE_OR_INSTANT, { message: 'dateTo deve ser uma data ISO 8601' })
  dateTo?: string;
}
