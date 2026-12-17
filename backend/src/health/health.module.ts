/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/health/health.module.ts
 * ------------------------------------------------------------
 * Módulo do endpoint de health.
 *
 * Papel no sistema: apenas registra o HealthController no Nest. Não exporta
 * nada e não depende de banco, autenticação ou configuração — isolamento
 * deliberado para a sonda de liveness funcionar mesmo com o resto degradado.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';

/** Registro mínimo: um controller, nenhum provider. Ver health.controller.ts. */
@Module({ controllers: [HealthController] })
export class HealthModule {}
