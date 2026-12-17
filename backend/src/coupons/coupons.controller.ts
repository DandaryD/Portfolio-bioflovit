/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/coupons/coupons.controller.ts
 * ------------------------------------------------------------
 * Rotas HTTP de cupons (/api/v1/coupons).
 *
 * Papel no sistema: listar, registrar e editar o vínculo entre um cupom já
 * criado manualmente na Yampi e o profissional de saúde dono dele. O
 * BioFlovit não cria cupom na Yampi: guarda código + promocode_id para
 * atribuir as vendas que chegam pelo webhook.
 *
 * RBAC: ADMIN e REPRESENTATIVE registram/editam (representante só na própria
 * carteira, conferido no service); a listagem é aberta aos três papéis, mas
 * escopada — profissional só vê os próprios cupons.
 * ============================================================
 */

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { CouponsService } from './coupons.service';
import { CreateCouponDto, ListCouponsDto, UpdateCouponDto } from './dto/coupon.dto';

/**
 * Controller fino: repassa usuário autenticado + DTO ao service, que impõe
 * escopo e regras. Descobrir o promocode_id a partir do código é outra rota
 * (POST /yampi/coupons/resolve, no módulo Yampi).
 */
@Controller('coupons')
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  /**
   * GET /coupons — lista paginada escopada pelo papel, com filtros de
   * profissional, ativo e busca por código ou nome do profissional.
   */
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListCouponsDto) {
    return this.coupons.list(user, query);
  }

  /**
   * POST /coupons (ADMIN/REPRESENTATIVE) — registra cupom existente na Yampi
   * para um profissional da carteira de quem pede. Ao registrar, pedidos que
   * já chegaram com esse promocode_id são atribuídos na mesma transação.
   */
  @Roles('ADMIN', 'REPRESENTATIVE')
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCouponDto) {
    return this.coupons.create(user, dto);
  }

  /**
   * PATCH /coupons/:id (ADMIN/REPRESENTATIVE) — corrige código, promocode_id
   * ou ativo, dentro do escopo. O dono do cupom não muda (ver DTO): trocar
   * de dono reescreveria vendas passadas.
   */
  @Roles('ADMIN', 'REPRESENTATIVE')
  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCouponDto,
  ) {
    return this.coupons.update(user, id, dto);
  }
}
