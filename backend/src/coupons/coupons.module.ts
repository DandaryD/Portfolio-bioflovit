/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/coupons/coupons.module.ts
 * ------------------------------------------------------------
 * Módulo de cupons.
 *
 * Papel no sistema: registra controller e service do registro de cupons.
 * As funções de atribuição (coupon-attribution.ts) são importadas direto
 * pelos services que precisam, sem passar por provider, porque são funções
 * transacionais puras sobre o cliente do Prisma.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { CouponsController } from './coupons.controller';
import { CouponsService } from './coupons.service';

/** Registro mínimo do recurso: rotas + regras. Ver controller e service. */
@Module({
  controllers: [CouponsController],
  providers: [CouponsService],
})
export class CouponsModule {}
