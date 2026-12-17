/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/professionals/professionals.controller.ts
 * ------------------------------------------------------------
 * Rotas HTTP de profissionais de saúde (médicos, nutricionistas e outras
 * categorias que indicam os produtos com cupom próprio).
 *
 * Papel no sistema: listar, cadastrar, ler, editar e editar o próprio
 * perfil. RBAC: ADMIN e REPRESENTATIVE listam/cadastram/editam, com o
 * representante restrito à própria carteira no service; a leitura
 * individual também aceita o próprio PROFESSIONAL; o perfil próprio é rota
 * separada, sem id, só para PROFESSIONAL.
 *
 * É pelo cadastro daqui (painel do representante, Profissionais, Novo
 * profissional) que o profissional nasce já com login, WhatsApp, registro
 * profissional e, opcionalmente, o cupom inicial da Yampi.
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
  CreateProfessionalDto,
  ListProfessionalsDto,
  UpdateProfessionalDto,
  UpdateProfessionalProfileDto,
} from './dto/professional.dto';
import { ProfessionalsService } from './professionals.service';

/**
 * Sem prefixo porque mistura /professionals (gestão) e /professional/profile
 * (o próprio profissional). Controller fino: escopo e regras no service.
 */
@Controller()
export class ProfessionalsController {
  constructor(private readonly professionals: ProfessionalsService) {}

  /**
   * GET /professionals (ADMIN/REPRESENTATIVE) — lista paginada; representante
   * só vê a própria carteira, mesmo se filtrar por outro representativeId.
   */
  @Roles('ADMIN', 'REPRESENTATIVE')
  @Get('professionals')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListProfessionalsDto,
  ) {
    return this.professionals.list(user, query);
  }

  /**
   * POST /professionals (ADMIN/REPRESENTATIVE) — cadastro completo, com
   * cupom inicial opcional. Representante cadastra sempre na própria
   * carteira; admin precisa informar o representante dono.
   */
  @Roles('ADMIN', 'REPRESENTATIVE')
  @Post('professionals')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProfessionalDto,
  ) {
    return this.professionals.create(user, dto);
  }

  /**
   * GET /professionals/:id (qualquer papel autenticado, escopado no service)
   * — admin, representante dono ou o próprio profissional; fora disso, 404.
   */
  @Get('professionals/:id')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.professionals.get(user, id);
  }

  /**
   * PATCH /professionals/:id (ADMIN/REPRESENTATIVE dono) — edição parcial.
   * Transferir de carteira (representativeId) é só do admin; desativar
   * derruba as sessões e preserva histórico e cupons.
   */
  @Roles('ADMIN', 'REPRESENTATIVE')
  @Patch('professionals/:id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProfessionalDto,
  ) {
    return this.professionals.update(user, id, dto);
  }

  /**
   * PATCH /professional/profile (PROFESSIONAL) — o próprio profissional edita
   * nome, WhatsApp e especialidade. Registro, e-mail, carteira e ativo não
   * estão no DTO: são decisão de admin/representante.
   */
  @Roles('PROFESSIONAL')
  @Patch('professional/profile')
  updateOwnProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfessionalProfileDto,
  ) {
    return this.professionals.updateOwnProfile(user, dto);
  }
}
