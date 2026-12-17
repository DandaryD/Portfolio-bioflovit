/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/app.module.ts
 * ------------------------------------------------------------
 * Módulo raiz: compõe todos os módulos de domínio do backend.
 *
 * Papel no sistema: registra configuração global validada, o limitador de
 * requisições (throttler) e os módulos de autenticação, representantes,
 * profissionais de saúde, cupons, solicitações, pedidos, Yampi, health e
 * Prisma. Também instala, como providers globais, o filtro único de erros
 * e os guards que protegem TODAS as rotas por padrão: rate limit, JWT e
 * papéis (RBAC). Rota pública é exceção explícita via decorator @Public().
 *
 * Arquitetura: monólito modular — fronteiras claras entre módulos, um só
 * banco e transações locais, sem microsserviços nem consistência eventual
 * entre cadastro, cupom e pedido.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard, RolesGuard } from './auth/guards';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { validateEnv } from './config/env';
import { CouponsModule } from './coupons/coupons.module';
import { HealthModule } from './health/health.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfessionalsModule } from './professionals/professionals.module';
import { RepresentativesModule } from './representatives/representatives.module';
import { RequestsModule } from './requests/requests.module';
import { YampiModule } from './yampi/yampi.module';

/**
 * Monólito modular: o domínio do MVP é pequeno e transacional, então os
 * módulos têm fronteiras claras mas compartilham um banco e transações
 * locais. Nada de microsserviço, fila ou consistência eventual entre
 * cadastro e pedido.
 *
 * Fora do MVP, e ausente daqui de propósito: pacientes, comissões, repasses,
 * telemedicina, agendamentos, chat, prontuários, recorrência e estornos.
 */
/**
 * Ordem dos guards globais importa: primeiro o throttler (corta abuso antes
 * de qualquer trabalho), depois o JwtAuthGuard (autentica e carrega o
 * usuário ativo do banco) e por fim o RolesGuard (confere o papel exigido
 * pelo decorator @Roles da rota). O filtro global padroniza todo erro no
 * formato { statusCode, message, error }, sem vazar detalhe interno.
 * ConfigModule é global e valida o ambiente na subida: configuração
 * inválida impede o processo de iniciar, em vez de falhar por requisição.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      // Teto geral por IP; login, refresh e resolve têm limites próprios.
      { name: 'default', ttl: 60_000, limit: 300 },
    ]),
    PrismaModule,
    AuthModule,
    HealthModule,
    RepresentativesModule,
    ProfessionalsModule,
    CouponsModule,
    RequestsModule,
    OrdersModule,
    YampiModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
