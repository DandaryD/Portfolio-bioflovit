/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/coupons/dto/coupon.dto.ts
 * ------------------------------------------------------------
 * DTOs de entrada das rotas de cupons.
 *
 * Papel no sistema: formato e validação de listagem, registro e edição. O
 * código segue a regra comum de cupom (maiúsculas, 3 a 40, sem espaços) e o
 * yampiPromocodeId viaja como string de dígitos, porque número JSON
 * perderia precisão em IDs grandes; a conversão para BigInt é do service.
 * ============================================================
 */

import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { CouponCodeField, YampiIdField } from '../../common/dto/fields';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { QueryBoolean } from '../../common/dto/transforms';

/**
 * Listagem: paginação/busca padrão + filtros opcionais de ativo e de
 * profissional. Os filtros só estreitam o escopo do papel, nunca o abrem.
 */
export class ListCouponsDto extends PaginationQueryDto {
  @IsOptional()
  @QueryBoolean()
  @IsBoolean({ message: 'active deve ser true ou false' })
  active?: boolean;

  @IsOptional()
  @IsUUID('all', { message: 'professionalId inválido' })
  professionalId?: string;
}

/**
 * Registro: profissional dono, código e promocode_id do cupom já criado na
 * Yampi, e ativo opcional (padrão: ativo). Sem campo de desconto/validade:
 * quem manda nas condições comerciais é a Yampi, não o BioFlovit.
 */
export class CreateCouponDto {
  @IsUUID('all', { message: 'professionalId inválido' })
  professionalId!: string;

  @CouponCodeField()
  code!: string;

  @YampiIdField()
  yampiPromocodeId!: string;

  @IsOptional()
  @IsBoolean({ message: 'active deve ser true ou false' })
  active?: boolean;
}

/**
 * Sem professionalId de propósito: cupom não muda de dono. Trocar o dono
 * reescreveria a quem as vendas passadas pertencem; o caminho correto é
 * desativar este e registrar outro.
 */
export class UpdateCouponDto {
  @IsOptional()
  @CouponCodeField()
  code?: string;

  @IsOptional()
  @YampiIdField()
  yampiPromocodeId?: string;

  @IsOptional()
  @IsBoolean({ message: 'active deve ser true ou false' })
  active?: boolean;
}
