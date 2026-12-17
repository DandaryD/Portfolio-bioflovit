/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/yampi/dto/yampi.dto.ts
 * ------------------------------------------------------------
 * DTO de entrada da consulta de cupom na Yampi.
 *
 * Papel no sistema: só o código do cupom, com a regra comum de normalização
 * e formato (maiúsculas, 3 a 40 caracteres, sem espaços). A resposta
 * (promocode_id e ativo) é montada pelo YampiClientService.
 * ============================================================
 */

import { CouponCodeField } from '../../common/dto/fields';

/**
 * Código como criado no painel da Yampi. Normalizado antes de validar e de
 * consultar, para a busca casar com o cupom independente da caixa digitada.
 */
export class ResolveCouponDto {
  @CouponCodeField()
  code!: string;
}
