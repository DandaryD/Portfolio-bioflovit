/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/common/dto/pagination-query.dto.ts
 * ------------------------------------------------------------
 * Query padrão das listagens: página, tamanho da página e busca textual.
 *
 * Papel no sistema: base que os DTOs de listagem de cada módulo estendem,
 * acrescentando seus filtros próprios (ativo, status, tipo etc.). Garante
 * que toda lista pagine igual: página a partir de 1, tamanho entre 1 e 100
 * (padrão 20) e busca opcional de até 150 caracteres. O teto de 100 protege
 * o banco de listagem gigante pedida por engano ou abuso.
 * ============================================================
 */

import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { OptionalSearch, QueryInteger } from './transforms';

/**
 * Valores chegam como texto na query string: QueryInteger converte "2" em 2
 * e deixa texto inválido reprovar no @IsInt; OptionalSearch trata busca
 * vazia como ausência de busca, não como filtro por string vazia.
 */
export class PaginationQueryDto {
  @IsOptional()
  @QueryInteger()
  @IsInt({ message: 'page deve ser um número inteiro' })
  @Min(1, { message: 'page deve ser no mínimo 1' })
  page: number = 1;

  @IsOptional()
  @QueryInteger()
  @IsInt({ message: 'pageSize deve ser um número inteiro' })
  @Min(1, { message: 'pageSize deve ser no mínimo 1' })
  @Max(100, { message: 'pageSize deve ser no máximo 100' })
  pageSize: number = 20;

  @IsOptional()
  @OptionalSearch()
  @IsString()
  @MaxLength(150)
  search?: string;
}
