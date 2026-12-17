/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/requests/requests.service.ts
 * ------------------------------------------------------------
 * Regras de negócio das solicitações do profissional.
 *
 * Papel no sistema: criação escopada ao profissional logado, listagem
 * (admin vê tudo, profissional só as próprias) e revisão exclusiva do admin
 * com máquina de estados: pendente pode ser aprovada ou recusada; aprovada
 * pode ser concluída (atendida); recusada e concluída são finais.
 *
 * Dois tipos no mesmo recurso: SAMPLE (amostra: produto, quantidade e
 * observações) e CONGRESS (bolsa: evento, data, local, valor solicitado em
 * centavos inteiros e justificativa). Campo do outro tipo é gravado nulo,
 * nunca misturado. O representativeId gravado é só o snapshot do vínculo,
 * para o admin saber de qual carteira veio — representante não acessa.
 * ============================================================
 */

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, ProfessionalRequestStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { requireProfessionalId } from '../common/access';
import { pageArgs, paginate } from '../common/pagination';
import { requestInclude, serializeRequest } from '../common/serializers';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateRequestDto,
  ListRequestsDto,
  ReviewRequestDto,
} from './dto/request.dto';

/**
 * Solicitações do profissional (amostra e bolsa de congresso/evento).
 *
 * Decisão do Sudo (2026-12-16): o profissional cria e vê as próprias;
 * somente o ADMIN lista e revisa. Representante não tem acesso — o
 * representativeId gravado é só o snapshot do vínculo, para o admin saber
 * de qual carteira veio o pedido.
 */
/**
 * Service do recurso. Entradas: usuário autenticado + DTO validado. Saídas:
 * solicitações serializadas (com WhatsApp do profissional para o admin
 * falar com ele). Erros: 400 para campo exigido pelo tipo ou transição
 * inválida, 403 sem perfil de profissional, 404 na revisão inexistente.
 */
@Injectable()
export class RequestsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Criação pelo profissional logado: resolve o perfil concreto, valida os
   * campos exigidos pelo tipo (validateByType) e grava já pendente, com o
   * representante atual como snapshot. Não aceita professionalId do corpo:
   * ninguém cria solicitação em nome de outro.
   */
  async create(user: AuthenticatedUser, dto: CreateRequestDto) {
    const professionalId = requireProfessionalId(user);
    const professional = await this.prisma.professional.findUnique({
      where: { id: professionalId },
      select: { id: true, representativeId: true },
    });
    if (!professional) {
      throw new ForbiddenException('Perfil de profissional de saúde não encontrado');
    }
    const data = this.validateByType(dto);
    const created = await this.prisma.professionalRequest.create({
      data: {
        professionalId: professional.id,
        representativeId: professional.representativeId,
        type: dto.type,
        ...data,
      },
      include: requestInclude,
    });
    return serializeRequest(created);
  }

  /**
   * Listagem escopada com filtros de tipo, status e busca (produto, evento
   * ou nome do profissional), da mais recente para a mais antiga. Página e
   * total na mesma transação.
   */
  async list(user: AuthenticatedUser, query: ListRequestsDto) {
    const filters: Prisma.ProfessionalRequestWhereInput[] = [this.scope(user)];
    if (query.type) filters.push({ type: query.type });
    if (query.status) filters.push({ status: query.status });
    if (query.search) {
      filters.push({
        OR: [
          { productName: { contains: query.search } },
          { eventName: { contains: query.search } },
          { professional: { user: { name: { contains: query.search } } } },
        ],
      });
    }
    const where: Prisma.ProfessionalRequestWhereInput = { AND: filters };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.professionalRequest.findMany({
        where,
        include: requestInclude,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.professionalRequest.count({ where }),
    ]);
    return paginate(
      records.map(serializeRequest),
      total,
      query.page,
      query.pageSize,
    );
  }

  /** Revisão é só do admin (Roles no controller); transição é validada aqui. */
  /**
   * Revisão do admin: confere existência e transição válida, grava novo
   * status, nota aparada (vazia vira null), quem revisou e quando. É o
   * rastro de auditoria mínimo de cada decisão.
   */
  async review(user: AuthenticatedUser, id: string, dto: ReviewRequestDto) {
    const current = await this.prisma.professionalRequest.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!current) throw new NotFoundException('Solicitação não encontrada');
    assertTransition(current.status, dto.status);
    const updated = await this.prisma.professionalRequest.update({
      where: { id },
      data: {
        status: dto.status,
        reviewNote: dto.reviewNote?.trim() ? dto.reviewNote.trim() : null,
        reviewedById: user.id,
        reviewedAt: new Date(),
      },
      include: requestInclude,
    });
    return serializeRequest(updated);
  }

  /** Admin vê tudo; profissional só as próprias. Representante nem chega. */
  scope(user: AuthenticatedUser): Prisma.ProfessionalRequestWhereInput {
    if (user.role === 'ADMIN') return {};
    return { professionalId: requireProfessionalId(user) };
  }

  /**
   * Exigências por tipo e montagem dos campos a gravar: amostra exige produto
   * e quantidade; bolsa exige evento, data válida e valor em centavos. Os
   * campos do outro tipo são forçados a null aqui, mesmo se o cliente os
   * enviar, para o registro nunca ficar ambíguo.
   */
  private validateByType(dto: CreateRequestDto) {
    if (dto.type === 'SAMPLE') {
      if (!dto.productName?.trim()) {
        throw new BadRequestException('Informe o produto da amostra');
      }
      if (dto.quantity === undefined) {
        throw new BadRequestException('Informe a quantidade da amostra');
      }
      return {
        productName: dto.productName.trim(),
        quantity: dto.quantity,
        notes: dto.notes?.trim() ? dto.notes.trim() : null,
        eventName: null,
        eventDate: null,
        eventLocation: null,
        requestedAmountCents: null,
        justification: null,
      };
    }
    if (!dto.eventName?.trim()) {
      throw new BadRequestException('Informe o nome do congresso ou evento');
    }
    if (!dto.eventDate) {
      throw new BadRequestException('Informe a data do congresso ou evento');
    }
    const eventDate = parseEventDate(dto.eventDate);
    if (dto.requestedAmountCents === undefined) {
      throw new BadRequestException('Informe o valor solicitado da bolsa');
    }
    return {
      productName: null,
      quantity: null,
      notes: null,
      eventName: dto.eventName.trim(),
      eventDate,
      eventLocation: dto.eventLocation?.trim() ? dto.eventLocation.trim() : null,
      requestedAmountCents: dto.requestedAmountCents,
      justification: dto.justification?.trim() ? dto.justification.trim() : null,
    };
  }
}

/** AAAA-MM-DD válido de verdade (2026-02-30 reprova), gravado como DATE. */
export function parseEventDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new BadRequestException('eventDate deve ser uma data no formato AAAA-MM-DD');
  }
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (
    date.getUTCFullYear() !== Number(y) ||
    date.getUTCMonth() !== Number(m) - 1 ||
    date.getUTCDate() !== Number(d)
  ) {
    throw new BadRequestException('eventDate não é uma data válida');
  }
  return date;
}

/**
 * Máquina de estados da solicitação. Lista vazia = estado final. É a fonte
 * única do que review() aceita; o frontend apenas reflete estes botões.
 */
const TRANSITIONS: Record<ProfessionalRequestStatus, ProfessionalRequestStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['FULFILLED'],
  REJECTED: [],
  FULFILLED: [],
};

/**
 * Lança 400 se a transição pedida não estiver na máquina de estados, com a
 * mensagem nomeando origem e destino para o admin entender a recusa.
 */
export function assertTransition(
  from: ProfessionalRequestStatus,
  to: ProfessionalRequestStatus,
): void {
  if (!TRANSITIONS[from].includes(to)) {
    throw new BadRequestException(
      `Transição inválida: solicitação ${from} não pode virar ${to}`,
    );
  }
}
