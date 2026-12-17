/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/health/health.controller.ts
 * ------------------------------------------------------------
 * Endpoint de liveness (GET /api/v1/health).
 *
 * Papel no sistema: responder rápido que o processo está vivo, para o
 * balanceador/monitoração e para conferência manual pós-deploy. É rota
 * pública e sem rate limit de propósito, e NÃO consulta o banco: se o
 * banco cair, o health continua respondendo e o problema aparece nas rotas
 * de negócio, em vez de o monitor matar um processo saudável.
 * Saída: { status: "ok", timestamp ISO 8601 UTC }.
 * ============================================================
 */

import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators';

/**
 * Controller mínimo, sem service: não há regra de negócio nem dependência
 * além do relógio. @Public() dispensa o JWT global e @SkipThrottle() dispensa
 * o limite por IP, porque sondas de saúde chamam com frequência.
 */
@Controller('health')
export class HealthController {
  /** Liveness: não consulta o banco, de propósito. */
  @Public()
  @SkipThrottle()
  @Get()
  health() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}
