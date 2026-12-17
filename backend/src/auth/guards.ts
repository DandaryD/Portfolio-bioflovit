/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/auth/guards.ts
 * ------------------------------------------------------------
 * Guards globais de autenticação (JWT) e autorização por papel (RBAC).
 *
 * Papel no sistema: toda rota nasce protegida. O JwtAuthGuard exige Bearer
 * válido, confere assinatura/validade/tipo do token e relê o usuário ativo
 * do banco; o RolesGuard confere se o papel do usuário está na lista do
 * @Roles da rota. Só rotas @Public() escapam do primeiro (health, login,
 * refresh, logout e webhook assinado da Yampi).
 *
 * Importante: papel é só a primeira porta. "Este profissional é da sua
 * carteira?" é verificado de novo nos services, dentro da consulta.
 * ============================================================
 */

import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import type { AccessTokenPayload } from './auth.types';
import {
  AuthenticatedRequest,
  IS_PUBLIC_KEY,
  ROLES_KEY,
} from './decorators';

/**
 * Autenticação: resolve @Public() (handler vence classe), exige o cabeçalho
 * Authorization: Bearer, verifica o JWT (HS256, validade) e o type=access, e
 * carrega o usuário ativo. Qualquer falha vira 401 com mensagem genérica;
 * sucesso anexa o usuário à request para RolesGuard e @CurrentUser().
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Autenticação necessária');
    }
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(
        header.slice('Bearer '.length),
      );
    } catch {
      throw new UnauthorizedException('Token de acesso inválido ou expirado');
    }
    if (payload.type !== 'access' || typeof payload.sub !== 'string') {
      throw new UnauthorizedException('Token de acesso inválido ou expirado');
    }
    const user = await this.auth.loadActiveUser(payload.sub);
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado ou desativado');
    }
    request.user = user;
    return true;
  }
}

/**
 * Papel é só a primeira porta. A propriedade (este profissional é seu?) é
 * verificada de novo nos services, na cláusula da consulta.
 */
/**
 * Autorização por papel: sem @Roles na rota, qualquer usuário autenticado
 * passa; com @Roles, o papel precisa estar na lista, senão 403. Roda depois
 * do JwtAuthGuard, então request.user já existe nas rotas protegidas.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!roles || roles.length === 0) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user || !roles.includes(request.user.role)) {
      throw new ForbiddenException('Seu perfil não tem acesso a esta operação');
    }
    return true;
  }
}
