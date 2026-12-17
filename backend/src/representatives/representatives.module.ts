/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/representatives/representatives.module.ts
 * ------------------------------------------------------------
 * Módulo de representantes.
 *
 * Papel no sistema: registra controller e service do recurso. Não exporta
 * nada: outros módulos que precisam do representante leem pelo Prisma com
 * o escopo do usuário autenticado, sem depender deste módulo.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { RepresentativesController } from './representatives.controller';
import { RepresentativesService } from './representatives.service';

/** Registro mínimo do recurso: rotas + regras. Ver controller e service. */
@Module({
  controllers: [RepresentativesController],
  providers: [RepresentativesService],
})
export class RepresentativesModule {}
