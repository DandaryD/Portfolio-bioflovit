/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/requests/requests.module.ts
 * ------------------------------------------------------------
 * Módulo de solicitações do profissional (amostra e bolsa de congresso).
 *
 * Papel no sistema: registra controller e service do recurso. Isolado dos
 * demais módulos de propósito: representante não participa deste fluxo e
 * nenhum outro service depende dele.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';

/** Registro mínimo do recurso: rotas + regras. Ver controller e service. */
@Module({
  controllers: [RequestsController],
  providers: [RequestsService],
})
export class RequestsModule {}
