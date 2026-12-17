/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/auth/auth.module.ts
 * ------------------------------------------------------------
 * Módulo de autenticação: registra o JWT e expõe controller e service.
 *
 * Papel no sistema: configura o JwtModule com o segredo e a validade do
 * access token vindos do ambiente, fixa o algoritmo HS256 na assinatura E
 * na verificação (sem aceitar algoritmo diferente vindo do token, o que
 * evita ataques de confusão de algoritmo) e exporta AuthService/JwtModule
 * para os guards globais usarem.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { AppEnv } from '../config/env';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

/**
 * registerAsync porque segredo e TTL vêm do ConfigService já validado, não de
 * constantes no código. Access token é curto de propósito: quem sustenta a
 * sessão longa é o refresh token rotativo guardado (hasheado) no banco.
 */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: {
          algorithm: 'HS256' as const,
          expiresIn: config.get('JWT_ACCESS_TTL_SECONDS', { infer: true }),
        },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
