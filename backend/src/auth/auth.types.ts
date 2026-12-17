/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/auth/auth.types.ts
 * ------------------------------------------------------------
 * Tipos compartilhados da autenticação e nome do cookie de refresh.
 *
 * Papel no sistema: define o formato do usuário autenticado que circula
 * pela API depois que o guard valida o JWT (e que GET /auth/me devolve), o
 * payload esperado do access token e a constante do cookie, num lugar só
 * para controller, guards, decorators e services concordarem.
 *
 * Papéis (Role, do schema Prisma): ADMIN, REPRESENTATIVE e PROFESSIONAL.
 * representativeId/professionalId vêm preenchidos só no papel correspondente
 * e são a base do escopo de dados de cada painel.
 * ============================================================
 */

import type { Role } from '@prisma/client';

/** Usuário autenticado, já com o id do perfil do papel (contrato da API). */
export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  representativeId: string | null;
  professionalId: string | null;
}

/**
 * Payload do JWT de acesso. O campo type separa este token de qualquer outro
 * uso futuro do mesmo segredo: o guard rejeita token sem type=access.
 */
export interface AccessTokenPayload {
  sub: string;
  role: Role;
  type: 'access';
}

/** Nome do cookie HttpOnly que carrega o refresh token (só nas rotas /auth). */
export const REFRESH_COOKIE = 'bioflovit_refresh';
