/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/common/access.ts
 * ------------------------------------------------------------
 * Helpers de exigência de perfil concreto do usuário autenticado.
 *
 * Papel no sistema: ponte entre o papel (ADMIN/REPRESENTATIVE/PROFESSIONAL)
 * e o id do perfil correspondente. Services que operam "na minha carteira"
 * ou "nos meus dados" chamam estes helpers para obter o id já conferido, em
 * vez de confiar em id vindo do corpo ou da query — é assim que o escopo de
 * cada painel é imposto na consulta, e não filtrado depois dela.
 * ============================================================
 */

import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';

/**
 * O papel diz o que a pessoa é; estes helpers exigem o perfil concreto.
 * Um usuário REPRESENTATIVE sem perfil é dado inconsistente, não um
 * representante com acesso a tudo.
 */
/**
 * Devolve o id do representante logado ou lança 403. Papel REPRESENTATIVE
 * sem perfil vinculado é dado inconsistente e não ganha acesso a nada.
 */
export function requireRepresentativeId(user: AuthenticatedUser): string {
  if (user.role !== 'REPRESENTATIVE' || !user.representativeId) {
    throw new ForbiddenException('Perfil de representante não encontrado');
  }
  return user.representativeId;
}

/**
 * Devolve o id do profissional de saúde logado ou lança 403, com a mesma
 * lógica: sem perfil concreto, sem acesso aos próprios dados/solicitações.
 */
export function requireProfessionalId(user: AuthenticatedUser): string {
  if (user.role !== 'PROFESSIONAL' || !user.professionalId) {
    throw new ForbiddenException(
      'Perfil de profissional de saúde não encontrado',
    );
  }
  return user.professionalId;
}
