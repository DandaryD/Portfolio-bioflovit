/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/representatives/representatives.controller.ts
 * ------------------------------------------------------------
 * Rotas HTTP de representantes (a equipe comercial que atende os
 * profissionais de saúde e é dona de uma carteira deles).
 *
 * Papel no sistema: expõe listagem, criação, leitura, edição e edição do
 * próprio perfil. RBAC: só ADMIN lista, cria e edita representantes;
 * REPRESENTATIVE lê apenas a si mesmo e edita o próprio perfil por rota
 * separada, sem id no caminho (não há como apontar para outro).
 * PROFESSIONAL não acessa nenhuma rota deste controller.
 *
 * Controller fino: DTO valida a entrada, service impõe escopo e regras.
 * ============================================================
 */

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import {
  CreateRepresentativeDto,
  ListRepresentativesDto,
  UpdateRepresentativeDto,
  UpdateRepresentativeProfileDto,
} from './dto/representative.dto';
import { RepresentativesService } from './representatives.service';

/**
 * Sem prefixo no controller porque as rotas misturam dois recursos:
 * /representatives (gestão pelo admin) e /representative/profile (o próprio
 * representante). O @Roles de cada rota é a primeira porta; o service
 * confere de novo a propriedade (ex.: representante lendo outro id recebe
 * 404, sem pista de que o registro existe).
 */
@Controller()
export class RepresentativesController {
  constructor(private readonly representatives: RepresentativesService) {}

  /**
   * GET /representatives (ADMIN) — lista paginada com busca por nome/e-mail e
   * filtro de ativo. Saída: envelope { data, meta } serializado.
   */
  @Roles('ADMIN')
  @Get('representatives')
  list(@Query() query: ListRepresentativesDto) {
    return this.representatives.list(query);
  }

  /**
   * POST /representatives (ADMIN) — cria usuário + perfil de representante
   * com senha inicial definida pelo admin (hash Argon2id no service).
   * E-mail já usado responde 409.
   */
  @Roles('ADMIN')
  @Post('representatives')
  create(@Body() dto: CreateRepresentativeDto) {
    return this.representatives.create(dto);
  }

  /**
   * GET /representatives/:id (ADMIN ou o próprio REPRESENTATIVE) — id fora
   * do formato UUID reprova no ParseUUIDPipe (400); representante pedindo
   * outro id recebe 404.
   */
  @Roles('ADMIN', 'REPRESENTATIVE')
  @Get('representatives/:id')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.representatives.get(user, id);
  }

  /**
   * PATCH /representatives/:id (ADMIN) — edição parcial: nome, e-mail,
   * WhatsApp (null limpa) e ativo. Desativar derruba as sessões na hora e
   * preserva o histórico (sem exclusão física).
   */
  @Roles('ADMIN')
  @Patch('representatives/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRepresentativeDto,
  ) {
    return this.representatives.update(id, dto);
  }

  /**
   * PATCH /representative/profile (REPRESENTATIVE) — o próprio representante
   * edita só nome e WhatsApp. E-mail, ativo e papel não estão no DTO, então
   * nem tentando ele altera o que é decisão do admin.
   */
  @Roles('REPRESENTATIVE')
  @Patch('representative/profile')
  updateOwnProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateRepresentativeProfileDto,
  ) {
    return this.representatives.updateOwnProfile(user, dto);
  }
}
