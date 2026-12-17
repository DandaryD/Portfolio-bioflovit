/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/orders/orders.module.ts
 * ------------------------------------------------------------
 * Módulo de pedidos e dashboards.
 *
 * Papel no sistema: registra controller e service de leitura de pedidos.
 * A escrita de pedidos pertence ao módulo Yampi (webhook); aqui é só
 * consulta escopada e agregação para os painéis.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

/** Registro mínimo do recurso: rotas + consultas. Ver controller e service. */
@Module({
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
