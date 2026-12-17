/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/auth/decorators.ts
 * ------------------------------------------------------------
 * Decorators de autenticação/autorização usados pelos controllers.
 *
 * Papel no sistema: é a linguagem declarativa do RBAC nas rotas —
 * @Public() marca a exceção sem login, @Roles(...) lista os papéis
 * permitidos e @CurrentUser() injeta o usuário já autenticado no handler.
 * Os guards globais leem os metadados definidos aqui; sem decorator, a rota
 * exige login e aceita qualquer papel (o escopo fino é do service).
 * ============================================================
 */

import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Role } from '@prisma/client';
import type { Request } from 'express';
import type { AuthenticatedUser } from './auth.types';

/** Chaves de metadado lidas pelos guards via Reflector. Prefixo evita colisão. */
export const IS_PUBLIC_KEY = 'bioflovit:isPublic';
export const ROLES_KEY = 'bioflovit:roles';

/** Rota sem autenticação (health, login, refresh, webhook assinado). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Papéis autorizados. Sem o decorator, qualquer usuário autenticado. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Request do Express acrescido do usuário autenticado, preenchido pelo
 * JwtAuthGuard. Opcional no tipo porque rotas públicas não têm usuário.
 */
export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/**
 * Injeta o AuthenticatedUser no parâmetro do handler. Se usado numa rota
 * pública (erro de programação, não do cliente), lança erro em vez de
 * entregar undefined e deixar o service decidir errado.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      // Só acontece se uma rota pública pedir o usuário: erro de programação.
      throw new Error('CurrentUser usado em rota sem autenticação');
    }
    return request.user;
  },
);
