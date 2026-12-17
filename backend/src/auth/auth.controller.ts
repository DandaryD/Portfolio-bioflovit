/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/auth/auth.controller.ts
 * ------------------------------------------------------------
 * Rotas HTTP de autenticação: login, refresh, logout, "quem sou eu" e
 * troca de senha (prefixo /api/v1/auth).
 *
 * Papel no sistema: traduz HTTP para o AuthService e cuida da parte que é
 * só do transporte — o cookie HttpOnly do refresh token. O access token
 * (JWT curto) volta no corpo JSON e o frontend o envia como Bearer; o
 * refresh token (longo e rotativo) nunca aparece no corpo, só no cookie,
 * para JavaScript da página não conseguir lê-lo.
 *
 * Não há cadastro público: contas nascem pelos cadastros de representante
 * (admin) e de profissional (admin ou representante dono da carteira).
 * ============================================================
 */

import {
  Body,
  Controller,
  Get,
  HttpCode,
  ForbiddenException,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import type { AppEnv } from '../config/env';
import { AuthService, SessionResult } from './auth.service';
import { AuthenticatedUser, REFRESH_COOKIE } from './auth.types';
import { CurrentUser, Public } from './decorators';
import { ChangePasswordDto, LoginDto } from './dto/auth.dto';

/**
 * Controller fino: validação de entrada fica nos DTOs, regra de sessão fica
 * no AuthService. Login, refresh e logout são @Public() porque ainda não há
 * access token válido nesses momentos; a proteção deles é rate limit severo,
 * conferência de origem do navegador e o próprio refresh token/credencial.
 */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  /**
   * Opções do cookie de refresh: HttpOnly (invisível ao JavaScript), Secure e
   * SameSite vindos do ambiente, path restrito às rotas de autenticação (o
   * cookie não viaja para a API inteira) e validade igual à da sessão no
   * banco, para navegador e servidor expirarem juntos.
   */
  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      sameSite: this.config.get('COOKIE_SAME_SITE', { infer: true }),
      // O cookie só viaja para as rotas de autenticação, não para a API toda.
      path: '/api/v1/auth',
      maxAge:
        this.config.get('REFRESH_TTL_DAYS', { infer: true }) *
        24 *
        60 *
        60 *
        1000,
    };
  }

  /**
   * Resposta padrão de login/refresh: grava o novo refresh token no cookie e
   * devolve só { accessToken, user }. Centralizar aqui garante que nenhuma
   * rota vaze o refresh token no JSON por descuido.
   */
  private respondWithSession(response: Response, session: SessionResult) {
    response.cookie(REFRESH_COOKIE, session.refreshToken, this.cookieOptions());
    // O refresh token nunca aparece no corpo: JavaScript não pode lê-lo.
    return { accessToken: session.accessToken, user: session.user };
  }

  /** Cookie é credencial ambiente: POST de navegador só da allowlist. */
  /**
   * Defesa CSRF das rotas que agem a partir do cookie (refresh/logout): se a
   * requisição traz Origin de navegador, ela precisa estar na allowlist do
   * CORS. Requisição sem Origin (ex.: cliente não-navegador) não é barrada
   * aqui, mas continua precisando do refresh token válido.
   */
  private assertBrowserOrigin(request: Request): void {
    const origin = request.headers.origin;
    if (
      origin &&
      !this.config.get('CORS_ORIGINS', { infer: true }).includes(origin)
    ) {
      throw new ForbiddenException('Origem não autorizada');
    }
  }

  /** Lê o refresh token do cookie, tratando qualquer valor não-texto como ausência. */
  private refreshCookie(request: Request): string | undefined {
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const value = cookies?.[REFRESH_COOKIE];
    return typeof value === 'string' && value !== '' ? value : undefined;
  }

  /**
   * POST /auth/login — entrada: { email, password } já normalizados/validados
   * pelo DTO. Saída 200: { accessToken, user } + cookie de refresh.
   * Erros: 401 genérico para e-mail/senha inválidos (sem revelar qual dos
   * dois) e 401 específico para usuário desativado. Limite de 10/min por IP
   * contra força bruta.
   */
  @Public()
  // Limite severo no login: 10 tentativas por minuto por IP.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.auth.login(dto.email, dto.password);
    return this.respondWithSession(response, session);
  }

  /**
   * POST /auth/refresh — sem corpo: a credencial é o cookie. Rotaciona a
   * sessão (o token apresentado é revogado e outro é emitido) e devolve um
   * access token novo. Reuso de token já revogado derruba todas as sessões
   * do usuário (sinal de roubo; ver AuthService.refresh).
   */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertBrowserOrigin(request);
    const session = await this.auth.refresh(this.refreshCookie(request));
    return this.respondWithSession(response, session);
  }

  /**
   * POST /auth/logout — revoga a sessão do cookie, se houver, e limpa o
   * cookie. Idempotente: sair sem sessão também responde 204.
   */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    this.assertBrowserOrigin(request);
    await this.auth.logout(this.refreshCookie(request));
    response.clearCookie(REFRESH_COOKIE, {
      ...this.cookieOptions(),
      maxAge: undefined,
    });
  }

  /**
   * GET /auth/me — devolve o usuário autenticado já resolvido pelo guard
   * (inclui representativeId/professionalId conforme o papel). O frontend usa
   * isto para montar o painel certo sem decodificar o JWT por conta própria.
   */
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  /**
   * PATCH /auth/password — troca a própria senha exigindo a atual. Ao trocar,
   * todas as sessões são revogadas e o cookie é limpo: quem estava logado em
   * outro dispositivo (ou com a senha antiga vazada) perde o acesso e precisa
   * entrar de novo. Responde 204.
   */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Patch('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.changePassword(user.id, dto.currentPassword, dto.newPassword);
    response.clearCookie(REFRESH_COOKIE, {
      ...this.cookieOptions(),
      maxAge: undefined,
    });
  }
}
