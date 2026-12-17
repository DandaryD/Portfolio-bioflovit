/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/requests/requests.controller.ts
 * ------------------------------------------------------------
 * Rotas HTTP de solicitações do profissional (/api/v1/requests): amostra de
 * produto e bolsa para congresso/evento.
 *
 * Papel no sistema: o PROFESSIONAL cria e lista as próprias solicitações e
 * acompanha o status; somente o ADMIN lista tudo e revisa
 * (aprovar/recusar/concluir). REPRESENTATIVE não tem acesso a nenhum
 * endpoint deste controller — recebe 403 pelo @Roles, sem tela nem rota.
 *
 * O contato sobre a solicitação é pelo WhatsApp do profissional, que a
 * listagem do admin já traz serializado para montar a conversa.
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
import { RequestsService } from './requests.service';
import {
  CreateRequestDto,
  ListRequestsDto,
  ReviewRequestDto,
} from './dto/request.dto';

/**
 * Profissional cria e lista as próprias; somente ADMIN revisa.
 * Representante não tem acesso a nenhum endpoint de solicitações (403).
 */
/**
 * Controller fino: tipo/status e transições são regra do RequestsService;
 * aqui só o RBAC de cada rota e o repasse de usuário + DTO.
 */
@Controller('requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  /**
   * GET /requests (ADMIN/PROFESSIONAL) — lista paginada escopada: admin vê
   * todas, profissional só as próprias; filtros de tipo, status e busca.
   */
  @Roles('ADMIN', 'PROFESSIONAL')
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListRequestsDto) {
    return this.requests.list(user, query);
  }

  /**
   * POST /requests (PROFESSIONAL) — cria solicitação de amostra ou de bolsa,
   * já nascendo pendente e vinculada ao profissional logado e ao
   * representante da carteira dele (snapshot para o admin identificar).
   */
  @Roles('PROFESSIONAL')
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateRequestDto) {
    return this.requests.create(user, dto);
  }

  /**
   * PATCH /requests/:id/review (ADMIN) — revisa: aprova/recusa a pendente ou
   * conclui a aprovada, com nota opcional. Transição fora da máquina de
   * estados responde 400 no service.
   */
  @Roles('ADMIN')
  @Patch(':id/review')
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewRequestDto,
  ) {
    return this.requests.review(user, id, dto);
  }
}
