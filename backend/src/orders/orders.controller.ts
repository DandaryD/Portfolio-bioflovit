/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/orders/orders.controller.ts
 * ------------------------------------------------------------
 * Rotas HTTP de pedidos e dos três dashboards (prefixo /api/v1).
 *
 * Papel no sistema: leitura dos pedidos que chegam pelo webhook da Yampi —
 * não há criação nem edição manual de pedido; quem escreve pedido é a
 * integração. Expõe listagem e detalhe escopados por papel e um dashboard
 * por painel: admin, representante e profissional, cada um só com os
 * números do seu escopo.
 * ============================================================
 */

import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ListOrdersDto } from './dto/order.dto';
import { OrdersService } from './orders.service';

/**
 * Sem prefixo porque mistura /orders e os dashboards de cada painel.
 * Controller fino: escopo, filtros e agregações ficam no OrdersService.
 */
@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /**
   * GET /orders (qualquer papel autenticado, escopado) — lista paginada de
   * pedidos com filtros de status, profissional, representante, só pagos,
   * período e busca. Pedido sem cupom conhecido só aparece para o admin.
   */
  @Get('orders')
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListOrdersDto) {
    return this.orders.list(user, query);
  }

  /**
   * GET /orders/:id (escopado) — detalhe com itens; pedido fora do escopo
   * responde 404, igual a inexistente.
   */
  @Get('orders/:id')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orders.get(user, id);
  }

  /**
   * GET /admin/dashboard (ADMIN) — somente quantidade de profissionais e
   * total vendido pago da loja. Escopo fechado de propósito.
   */
  @Roles('ADMIN')
  @Get('admin/dashboard')
  adminDashboard() {
    return this.orders.adminDashboard();
  }

  /**
   * GET /representative/dashboard (REPRESENTATIVE) — profissionais da
   * carteira, pedidos pagos atribuídos e total vendido da carteira.
   */
  @Roles('REPRESENTATIVE')
  @Get('representative/dashboard')
  representativeDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.orders.representativeDashboard(user);
  }

  /**
   * GET /professional/dashboard (PROFESSIONAL) — pedidos pagos e total
   * vendido pelos cupons dele, com a lista dos próprios cupons.
   */
  @Roles('PROFESSIONAL')
  @Get('professional/dashboard')
  professionalDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.orders.professionalDashboard(user);
  }
}
