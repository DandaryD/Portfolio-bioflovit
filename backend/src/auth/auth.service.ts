/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/auth/auth.service.ts
 * ------------------------------------------------------------
 * Regras de sessão do BioFlovit: login, refresh rotativo, logout e troca
 * de senha. É o coração da autenticação; o controller só faz o transporte.
 *
 * Modelo de sessão em duas peças:
 * - Access token JWT curto (minutos), assinado com HS256, enviado como
 *   Bearer. Carrega sub (id do usuário), role e type=access.
 * - Refresh token opaco e longo (dias), entregue em cookie HttpOnly. No
 *   banco fica só o SHA-256 dele, então vazar o banco não entrega sessões.
 *   Cada uso rotaciona o token; reuso de token revogado é tratado como
 *   roubo e revoga todas as sessões do usuário.
 *
 * Senhas são verificadas com Argon2id (ver password.ts) e usuário desativado
 * não entra nem renova sessão, mesmo com credencial correta.
 * ============================================================
 */

import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from './auth.types';
import { getDummyHash, hashPassword, verifyPassword } from './password';

/**
 * Perfis que acompanham o usuário nas consultas de autenticação: só os ids.
 * É deles que saem representativeId/professionalId do usuário autenticado,
 * usados depois para escopar consultas (carteira do representante, dados do
 * próprio profissional) sem nova ida ao banco a cada service.
 */
const userWithProfiles = {
  representative: { select: { id: true } },
  professional: { select: { id: true } },
} as const;

interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: AuthenticatedUser['role'];
  active: boolean;
  representative: { id: string } | null;
  professional: { id: string } | null;
}

/**
 * SHA-256 do refresh token, formato gravado no banco. Hash rápido basta aqui
 * (diferente de senha): o token já nasce com 48 bytes aleatórios, então não
 * há dicionário para atacar; o objetivo é só não guardar a credencial crua.
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Resultado interno de login/refresh. O refreshToken daqui vai direto para o
 * cookie HttpOnly no controller e nunca é serializado no corpo da resposta.
 */
export interface SessionResult {
  accessToken: string;
  refreshToken: string;
  user: AuthenticatedUser;
}

/**
 * Service de autenticação. Depende do Prisma (usuários e sessões), do
 * JwtService (assinar o access token) e da configuração (validade do
 * refresh). Não conhece HTTP, cookie nem DTO: recebe valores já validados.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  /**
   * Converte o registro do banco no contrato AuthenticatedUser da API,
   * achatando os ids de perfil e descartando passwordHash/active — o que não
   * está nesta lista explícita não sai daqui.
   */
  private toAuthenticatedUser(user: UserRecord): AuthenticatedUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      representativeId: user.representative?.id ?? null,
      professionalId: user.professional?.id ?? null,
    };
  }

  /**
   * Carrega o usuário do banco a cada requisição autenticada. Custa uma
   * consulta indexada e compra uma garantia que JWT sozinho não dá:
   * desativar um usuário corta o acesso na hora, não no fim do token.
   */
  /**
   * Usado pelo JwtAuthGuard em toda requisição autenticada: relê o usuário do
   * banco e devolve null se ele não existir ou estiver desativado. Entrada:
   * id vindo do sub do JWT. Saída: usuário autenticado ou null (o guard
   * traduz null para 401).
   */
  async loadActiveUser(id: string): Promise<AuthenticatedUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: userWithProfiles,
    });
    if (!user || !user.active) return null;
    return this.toAuthenticatedUser(user);
  }

  /**
   * Login por e-mail (já normalizado) e senha. A verificação Argon2 roda
   * mesmo quando o e-mail não existe, contra um hash descartável, para o
   * tempo de resposta não revelar quais e-mails estão cadastrados. Senha
   * errada e e-mail inexistente têm a mesma mensagem; usuário desativado só
   * é revelado depois da senha correta. Sucesso cria uma sessão nova
   * (refresh token) e devolve access token + usuário.
   */
  async login(email: string, password: string): Promise<SessionResult> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: userWithProfiles,
    });
    // Mesmo custo de Argon2 com e sem usuário: o tempo não enumera e-mails.
    const valid = await verifyPassword(
      user?.passwordHash ?? (await getDummyHash()),
      password,
    );
    if (!user || !valid) {
      throw new UnauthorizedException('E-mail ou senha inválidos');
    }
    if (!user.active) {
      throw new UnauthorizedException(
        'Usuário desativado. Procure o administrador.',
      );
    }
    const refreshToken = await this.createSession(user.id);
    return {
      accessToken: await this.signAccessToken(user),
      refreshToken,
      user: this.toAuthenticatedUser(user),
    };
  }

  /**
   * Refresh rotativo: cada uso revoga o token apresentado e emite outro.
   * Token já revogado apresentado de novo é sinal de roubo (o dono legítimo
   * já o trocou), então todas as sessões do usuário caem.
   */
  /**
   * Renovação com rotação: valida o token apresentado pelo hash, confere
   * revogação/expiração e se o usuário segue ativo, revoga o token usado e
   * emite o próximo, tudo em transação. A revogação condicional
   * (updateMany com revokedAt nulo e contagem conferida) torna a rotação
   * atômica: duas requisições simultâneas com o mesmo token não geram duas
   * sessões válidas. Token já revogado apresentado de novo revoga TODAS as
   * sessões do usuário antes de responder 401.
   */
  async refresh(refreshToken: string | undefined): Promise<SessionResult> {
    if (!refreshToken) {
      throw new UnauthorizedException('Sessão não encontrada');
    }
    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash: hashRefreshToken(refreshToken) },
    });
    if (!session) {
      throw new UnauthorizedException('Sessão inválida');
    }
    if (session.revokedAt) {
      await this.prisma.refreshSession.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Sessão inválida');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Sessão expirada');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      include: userWithProfiles,
    });
    if (!user || !user.active) {
      throw new UnauthorizedException('Sessão inválida');
    }

    const nextToken = randomBytes(48).toString('base64url');
    await this.prisma.$transaction(async (tx) => {
      // updateMany com revokedAt: null torna a rotação atômica — duas
      // requisições com o mesmo token não geram duas sessões válidas.
      const revoked = await tx.refreshSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) {
        throw new UnauthorizedException('Sessão inválida');
      }
      await tx.refreshSession.create({
        data: {
          userId: user.id,
          tokenHash: hashRefreshToken(nextToken),
          expiresAt: this.refreshExpiry(),
        },
      });
    });

    return {
      accessToken: await this.signAccessToken(user),
      refreshToken: nextToken,
      user: this.toAuthenticatedUser(user),
    };
  }

  /**
   * Logout: revoga a sessão correspondente ao token, se ele existir. Sem
   * token ou com token desconhecido, não faz nada — sair é sempre seguro de
   * repetir e não revela se a sessão existia.
   */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    await this.prisma.refreshSession.updateMany({
      where: { tokenHash: hashRefreshToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Troca de senha do próprio usuário: exige a senha atual correta, recusa
   * repetir a mesma senha, grava o novo hash Argon2id e revoga todas as
   * sessões na mesma transação. O access token já emitido expira sozinho em
   * minutos; o refresh morre na hora.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await verifyPassword(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Senha atual incorreta');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'A nova senha deve ser diferente da atual',
      );
    }
    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      // Trocar a senha derruba todas as sessões, inclusive a atual.
      this.prisma.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  /** Instante de expiração de uma sessão nova, a partir do TTL em dias do ambiente. */
  private refreshExpiry(): Date {
    const days = this.config.get('REFRESH_TTL_DAYS', { infer: true });
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  /**
   * Cria a sessão do login: gera 48 bytes aleatórios (base64url) como refresh
   * token, grava só o hash com a expiração e devolve o token cru uma única
   * vez, para o controller colocá-lo no cookie.
   */
  private async createSession(userId: string): Promise<string> {
    const token = randomBytes(48).toString('base64url');
    await this.prisma.refreshSession.create({
      data: {
        userId,
        tokenHash: hashRefreshToken(token),
        expiresAt: this.refreshExpiry(),
      },
    });
    return token;
  }

  /**
   * Assina o JWT de acesso. Payload mínimo de propósito: sub, role e
   * type=access. Nome, e-mail e ids de perfil são relidos do banco pelo
   * guard, então o token não vira fonte de verdade desatualizada.
   */
  private signAccessToken(user: UserRecord): Promise<string> {
    return this.jwt.signAsync({
      sub: user.id,
      role: user.role,
      type: 'access',
    });
  }
}
