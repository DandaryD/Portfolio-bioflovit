/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/orders/orders.service.ts
 * ------------------------------------------------------------
 * Consultas de pedidos e agregações dos dashboards.
 *
 * Papel no sistema: lê os pedidos gravados pelo webhook da Yampi aplicando
 * o escopo de cada papel na própria consulta — ADMIN vê a loja inteira
 * (inclusive pedido sem cupom atribuído), REPRESENTATIVE só vendas da
 * carteira dele, PROFESSIONAL só vendas dos cupons dele. Filtros pedidos
 * pelo cliente só estreitam esse escopo, nunca o abrem.
 *
 * Totais usam a regra única de pedido pago (paidAt preenchido e status
 * diferente de cancelado/recusado) e são calculados dos pedidos, nunca de
 * contador solto que pudesse divergir. Valores saem como string decimal.
 * ============================================================
 */

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { requireProfessionalId, requireRepresentativeId } from '../common/access';
import { pageArgs, paginate } from '../common/pagination';
import {
  couponInclude,
  money,
  orderInclude,
  paidOrderWhere,
  serializeCoupon,
  serializeOrder,
} from '../common/serializers';
import { PrismaService } from '../prisma/prisma.service';
import { ListOrdersDto } from './dto/order.dto';

/**
 * Data pura cobre o dia inteiro em UTC; instante ISO é usado como veio.
 * Sem isso, dateTo=2026-12-12 excluiria quase todo o dia 12.
 */
export function parseDateFilter(
  value: string,
  edge: 'from' | 'to',
): Date {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = dateOnly
    ? new Date(`${value}T${edge === 'from' ? '00:00:00.000' : '23:59:59.999'}Z`)
    : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`Data inválida: ${value}`);
  }
  return parsed;
}

/**
 * Service de leitura. Entradas: usuário autenticado + query validada.
 * Saídas: pedidos serializados ou números de dashboard. Não escreve nada:
 * pedido nasce e muda só pelo webhook (e pela atribuição de cupom).
 */
@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Escopo do papel na consulta. Pedido sem cupom conhecido é visível ao
   * admin e a mais ninguém: não tem profissional nem representante.
   */
  scope(user: AuthenticatedUser): Prisma.OrderWhereInput {
    if (user.role === 'ADMIN') return {};
    if (user.role === 'REPRESENTATIVE') {
      return { representativeId: requireRepresentativeId(user) };
    }
    return { professionalId: requireProfessionalId(user) };
  }

  /**
   * Listagem escopada e filtrável: status da Yampi, profissional,
   * representante, só pagos, período sobre orderedAt e busca por número do
   * pedido, código do cupom ou nome do profissional. Ordena do mais recente
   * para o mais antigo; página e total na mesma transação. Período invertido
   * responde 400.
   */
  async list(user: AuthenticatedUser, query: ListOrdersDto) {
    const filters: Prisma.OrderWhereInput[] = [this.scope(user)];
    if (query.status) filters.push({ statusAlias: query.status });
    if (query.professionalId) {
      filters.push({ professionalId: query.professionalId });
    }
    if (query.representativeId) {
      filters.push({ representativeId: query.representativeId });
    }
    if (query.paidOnly) filters.push(paidOrderWhere);
    if (query.dateFrom || query.dateTo) {
      const from = query.dateFrom
        ? parseDateFilter(query.dateFrom, 'from')
        : undefined;
      const to = query.dateTo ? parseDateFilter(query.dateTo, 'to') : undefined;
      if (from && to && from > to) {
        throw new BadRequestException('dateFrom deve ser anterior a dateTo');
      }
      filters.push({
        orderedAt: {
          ...(from ? { gte: from } : {}),
          ...(to ? { lte: to } : {}),
        },
      });
    }
    if (query.search) {
      filters.push({
        OR: [
          { yampiOrderNumber: { contains: query.search } },
          { coupon: { code: { contains: query.search } } },
          { professional: { user: { name: { contains: query.search } } } },
        ],
      });
    }
    const where: Prisma.OrderWhereInput = { AND: filters };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: orderInclude,
        orderBy: [{ orderedAt: 'desc' }, { createdAt: 'desc' }],
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.order.count({ where }),
    ]);
    return paginate(
      records.map(serializeOrder),
      total,
      query.page,
      query.pageSize,
    );
  }

  /**
   * Detalhe escopado: busca por id já combinando o escopo do papel, então
   * pedido de outra carteira é indistinguível de inexistente (404).
   */
  async get(user: AuthenticatedUser, id: string) {
    const record = await this.prisma.order.findFirst({
      where: { AND: [{ id }, this.scope(user)] },
      include: orderInclude,
    });
    if (!record) throw new NotFoundException('Pedido não encontrado');
    return serializeOrder(record);
  }

  /**
   * Dashboard administrativo: SOMENTE profissionais cadastrados e total
   * vendido. É regra do escopo, não falta de ideia — páginas operacionais
   * são separadas. O total é a soma dos pedidos pagos da loja, inclusive os
   * sem cupom, calculada dos pedidos e nunca de um contador solto.
   */
  async adminDashboard() {
    const [professionalsCount, totals] = await this.prisma.$transaction([
      this.prisma.professional.count(),
      this.prisma.order.aggregate({
        where: paidOrderWhere,
        _sum: { valueTotal: true },
      }),
    ]);
    return { professionalsCount, totalSold: money(totals._sum.valueTotal) };
  }

  /**
   * Dashboard do representante: tamanho da carteira, quantidade de pedidos
   * pagos atribuídos a ele e total vendido, tudo restrito ao próprio id.
   */
  async representativeDashboard(user: AuthenticatedUser) {
    const representativeId = requireRepresentativeId(user);
    const [professionalsCount, totals] = await this.prisma.$transaction([
      this.prisma.professional.count({ where: { representativeId } }),
      this.prisma.order.aggregate({
        where: { AND: [{ representativeId }, paidOrderWhere] },
        _sum: { valueTotal: true },
        _count: { _all: true },
      }),
    ]);
    return {
      professionalsCount,
      paidOrdersCount: totals._count._all,
      totalSold: money(totals._sum.valueTotal),
    };
  }

  /**
   * Dashboard do profissional: pedidos pagos e total vendido pelos cupons
   * dele, mais os próprios cupons (código e promocode_id) para conferência.
   */
  async professionalDashboard(user: AuthenticatedUser) {
    const professionalId = requireProfessionalId(user);
    const [totals, coupons] = await this.prisma.$transaction([
      this.prisma.order.aggregate({
        where: { AND: [{ professionalId }, paidOrderWhere] },
        _sum: { valueTotal: true },
        _count: { _all: true },
      }),
      this.prisma.coupon.findMany({
        where: { professionalId },
        include: couponInclude,
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      paidOrdersCount: totals._count._all,
      totalSold: money(totals._sum.valueTotal),
      coupons: coupons.map(serializeCoupon),
    };
  }
}
