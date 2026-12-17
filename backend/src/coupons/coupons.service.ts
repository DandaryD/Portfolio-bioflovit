/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/coupons/coupons.service.ts
 * ------------------------------------------------------------
 * Regras de negócio do registro de cupons da Yampi.
 *
 * Papel no sistema: lista, registra e edita cupons mantendo a invariante
 * central do BioFlovit — cada cupom (código + promocode_id, ambos únicos)
 * pertence a um profissional, que pertence à carteira de um representante;
 * é esse vínculo que atribui cada venda do webhook a alguém.
 *
 * Escopo por papel aplicado na consulta: ADMIN vê tudo, REPRESENTATIVE só
 * cupons de profissionais da carteira dele, PROFESSIONAL só os próprios.
 * Registrar ou corrigir o promocode_id reatribui pedidos pendentes na mesma
 * transação, sem roubar pedido já atribuído.
 * ============================================================
 */

import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { requireProfessionalId, requireRepresentativeId } from '../common/access';
import { parseYampiId } from '../common/normalization';
import { pageArgs, paginate } from '../common/pagination';
import { couponInclude, serializeCoupon } from '../common/serializers';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertCouponAvailable,
  attributeUnassignedOrders,
  detachMismatchedOrders,
} from './coupon-attribution';
import {
  CreateCouponDto,
  ListCouponsDto,
  UpdateCouponDto,
} from './dto/coupon.dto';

/**
 * Service do recurso. Entradas: usuário autenticado + DTO validado. Saídas:
 * cupons serializados (promocode_id como string). Erros: 404 fora do escopo
 * ou inexistente, 409 para código/ID já registrados, 400 para ID malformado.
 */
@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Listagem escopada: o filtro do papel entra primeiro e os filtros pedidos
   * (profissional, ativo, busca) só estreitam. Ordena por código; página e
   * total na mesma transação.
   */
  async list(user: AuthenticatedUser, query: ListCouponsDto) {
    const filters: Prisma.CouponWhereInput[] = [this.scope(user)];
    if (query.professionalId) {
      filters.push({ professionalId: query.professionalId });
    }
    if (query.active !== undefined) filters.push({ active: query.active });
    if (query.search) {
      filters.push({
        OR: [
          { code: { contains: query.search } },
          { professional: { user: { name: { contains: query.search } } } },
        ],
      });
    }
    const where: Prisma.CouponWhereInput = { AND: filters };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.coupon.findMany({
        where,
        include: couponInclude,
        orderBy: { code: 'asc' },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.coupon.count({ where }),
    ]);
    return paginate(
      records.map(serializeCoupon),
      total,
      query.page,
      query.pageSize,
    );
  }

  /**
   * Registro de cupom já criado na Yampi: resolve o profissional dentro do
   * escopo de quem pede, converte o promocode_id para BigInt, confere
   * unicidade de código e ID e, em transação, cria o cupom e atribui os
   * pedidos que chegaram antes do registro com esse promocode_id.
   */
  async create(user: AuthenticatedUser, dto: CreateCouponDto) {
    const professional = await this.findManagedProfessional(
      user,
      dto.professionalId,
    );
    const yampiPromocodeId = parseYampiId(dto.yampiPromocodeId);
    await assertCouponAvailable(this.prisma, dto.code, yampiPromocodeId);

    const id = await this.prisma.$transaction(async (tx) => {
      const coupon = await tx.coupon.create({
        data: {
          professionalId: professional.id,
          code: dto.code,
          yampiPromocodeId,
          active: dto.active ?? true,
        },
      });
      // Webhook que chegou antes do registro manual encontra o dono agora.
      await attributeUnassignedOrders(
        tx,
        coupon,
        professional.representativeId,
      );
      return coupon.id;
    });
    return serializeCoupon(await this.findOrFail(id));
  }

  /**
   * Edição dentro do escopo: código, promocode_id e/ou ativo. Se o
   * promocode_id muda, pedidos atribuídos pelo ID antigo são desatribuídos e
   * os pendentes do ID novo são atribuídos, na mesma transação — corrigir um
   * ID digitado errado não mantém venda no profissional errado. Desativar o
   * cupom não desfaz atribuições passadas.
   */
  async update(user: AuthenticatedUser, id: string, dto: UpdateCouponDto) {
    const current = await this.prisma.coupon.findFirst({
      where: { AND: [{ id }, this.scope(user)] },
      include: { professional: { select: { id: true, representativeId: true } } },
    });
    if (!current) throw new NotFoundException('Cupom não encontrado');

    const code = dto.code ?? current.code;
    const yampiPromocodeId = dto.yampiPromocodeId
      ? parseYampiId(dto.yampiPromocodeId)
      : current.yampiPromocodeId;
    if (code !== current.code || yampiPromocodeId !== current.yampiPromocodeId) {
      await assertCouponAvailable(this.prisma, code, yampiPromocodeId, id);
    }

    await this.prisma.$transaction(async (tx) => {
      const coupon = await tx.coupon.update({
        where: { id },
        data: {
          code,
          yampiPromocodeId,
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        },
      });
      if (yampiPromocodeId !== current.yampiPromocodeId) {
        await detachMismatchedOrders(tx, coupon);
        await attributeUnassignedOrders(
          tx,
          coupon,
          current.professional.representativeId,
        );
      }
    });
    return serializeCoupon(await this.findOrFail(id));
  }

  /** Escopo do papel, aplicado na consulta e não depois dela. */
  /**
   * Cláusula de escopo do papel para consultas de cupom. Profissional cai no
   * ramo final e exige perfil concreto (403 se inconsistente).
   */
  private scope(user: AuthenticatedUser): Prisma.CouponWhereInput {
    if (user.role === 'ADMIN') return {};
    if (user.role === 'REPRESENTATIVE') {
      return {
        professional: { representativeId: requireRepresentativeId(user) },
      };
    }
    return { professionalId: requireProfessionalId(user) };
  }

  /**
   * Profissional alvo do registro, já escopado: representante só registra
   * cupom para profissional da própria carteira; fora disso, 404. Devolve
   * também o representativeId, usado na atribuição de pedidos pendentes.
   */
  private async findManagedProfessional(user: AuthenticatedUser, id: string) {
    const professional = await this.prisma.professional.findFirst({
      where: {
        AND: [
          { id },
          user.role === 'REPRESENTATIVE'
            ? { representativeId: requireRepresentativeId(user) }
            : {},
        ],
      },
      select: { id: true, representativeId: true },
    });
    if (!professional) {
      throw new NotFoundException('Profissional de saúde não encontrado');
    }
    return professional;
  }

  /** Relê o cupom com o include do serializador ou lança 404. */
  private async findOrFail(id: string) {
    const record = await this.prisma.coupon.findUnique({
      where: { id },
      include: couponInclude,
    });
    if (!record) throw new NotFoundException('Cupom não encontrado');
    return record;
  }
}
