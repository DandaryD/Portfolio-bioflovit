/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/common/serializers.ts
 * ------------------------------------------------------------
 * Serializadores: a forma exata de cada recurso nas respostas da API.
 *
 * Papel no sistema: converte registros do Prisma (com relações) no JSON do
 * contrato, campo a campo, de forma explícita. É a fronteira de saída: o
 * que não está listado aqui não sai — em especial passwordHash e tokens,
 * que nunca aparecem numa resposta. Dinheiro e IDs da Yampi saem como
 * string (precisão), datas como ISO 8601 UTC.
 *
 * Também define os includes padrão de cada recurso (quais relações carregar
 * para serializar) e a regra única de "pedido pago" usada por dashboards,
 * totais e filtro de pedidos.
 * ============================================================
 */

import { Prisma } from '@prisma/client';

/**
 * Formas serializadas do contrato (docs/ARQUITETURA.md, seção 7).
 *
 * Dinheiro e IDs da Yampi saem como strings; datas, ISO 8601 UTC. Nenhum
 * serializer expõe passwordHash ou token — a lista de campos é explícita de
 * propósito, para um campo novo no banco não vazar sozinho para a API.
 */

/**
 * Includes padrão por recurso. Cada um carrega exatamente as relações que o
 * serializador correspondente lê (ex.: profissional traz usuário,
 * representante com usuário e cupons em ordem de criação), evitando tanto
 * consulta faltando quanto dado carregado à toa.
 */
export const representativeInclude = {
  user: true,
  _count: { select: { professionals: true } },
} satisfies Prisma.RepresentativeInclude;

export const couponInclude = {
  professional: { include: { user: true } },
} satisfies Prisma.CouponInclude;

export const professionalInclude = {
  user: true,
  representative: { include: { user: true } },
  coupons: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.ProfessionalInclude;

export const requestInclude = {
  professional: { include: { user: true } },
  representative: { include: { user: true } },
  reviewedBy: { select: { id: true, name: true } },
} satisfies Prisma.ProfessionalRequestInclude;

export const orderInclude = {
  coupon: true,
  professional: { include: { user: true } },
  representative: { include: { user: true } },
  items: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.OrderInclude;

/**
 * Tipos dos registros com include, derivados do Prisma: se o schema mudar, o
 * TypeScript aponta aqui e nos serializadores o que precisa acompanhar.
 */
export type RepresentativeRecord = Prisma.RepresentativeGetPayload<{
  include: typeof representativeInclude;
}>;
export type CouponRecord = Prisma.CouponGetPayload<{
  include: typeof couponInclude;
}>;
export type ProfessionalRecord = Prisma.ProfessionalGetPayload<{
  include: typeof professionalInclude;
}>;
export type RequestRecord = Prisma.ProfessionalRequestGetPayload<{
  include: typeof requestInclude;
}>;

export type OrderRecord = Prisma.OrderGetPayload<{
  include: typeof orderInclude;
}>;

/** Decimal do Prisma (ou null de um SUM vazio) -> "1234.50". */
export function money(
  value: Prisma.Decimal | string | number | null | undefined,
): string {
  if (value === null || value === undefined) return '0.00';
  if (typeof value === 'string') return new Prisma.Decimal(value).toFixed(2);
  if (typeof value === 'number') return value.toFixed(2);
  return value.toFixed(2);
}

/**
 * Representante: dados do usuário (nome, e-mail, ativo) achatados com o
 * WhatsApp do perfil e a contagem de profissionais da carteira.
 */
export function serializeRepresentative(record: RepresentativeRecord) {
  return {
    id: record.id,
    userId: record.userId,
    name: record.user.name,
    email: record.user.email,
    whatsapp: record.whatsapp,
    active: record.user.active,
    professionalsCount: record._count.professionals,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Campos mínimos de um cupom para serializar. Existe separado do registro
 * completo porque o cupom também é serializado dentro do profissional, onde
 * o nome do dono já é conhecido e não precisa de relação carregada.
 */
interface CouponFields {
  id: string;
  professionalId: string;
  code: string;
  yampiPromocodeId: bigint;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Cupom: código legível e yampiPromocodeId como string. Os dois identificam
 * o mesmo cupom criado à mão na Yampi: o código é o que a pessoa digita e
 * vê; o promocode_id é o que o webhook de pedido traz para atribuir a venda.
 */
export function serializeCouponFields(
  record: CouponFields,
  professionalName: string,
) {
  return {
    id: record.id,
    professionalId: record.professionalId,
    professionalName,
    code: record.code,
    yampiPromocodeId: record.yampiPromocodeId.toString(),
    active: record.active,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/** Cupom avulso (listagem de cupons): o nome do dono vem da relação carregada. */
export function serializeCoupon(record: CouponRecord) {
  return serializeCouponFields(record, record.professional.user.name);
}

/**
 * Profissional de saúde: usuário achatado, vínculo com o representante
 *(id + nome), WhatsApp, especialidade, tipo de profissional e o registro
 * completo (tipo de conselho, número e UF — sem exigir um conselho único
 * para todas as categorias) e os cupons dele já serializados.
 */
export function serializeProfessional(record: ProfessionalRecord) {
  return {
    id: record.id,
    userId: record.userId,
    representativeId: record.representativeId,
    representativeName: record.representative.user.name,
    name: record.user.name,
    email: record.user.email,
    whatsapp: record.whatsapp,
    specialty: record.specialty,
    professionalType: record.professionalType,
    registrationType: record.registrationType,
    registrationNumber: record.registrationNumber,
    registrationState: record.registrationState,
    active: record.user.active,
    coupons: record.coupons.map((coupon) =>
      serializeCouponFields(coupon, record.user.name),
    ),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Solicitação (amostra ou bolsa de congresso/evento): profissional com nome
 * e WhatsApp (o admin usa o WhatsApp para falar com ele ao revisar),
 * representante do vínculo, campos do tipo pedido e o rastro da revisão
 *(quem revisou, quando e a nota). Data do evento sai como AAAA-MM-DD.
 */
export function serializeRequest(record: RequestRecord) {
  return {
    id: record.id,
    professionalId: record.professionalId,
    professionalName: record.professional.user.name,
    professionalWhatsapp: record.professional.whatsapp,
    representativeId: record.representativeId,
    representativeName: record.representative.user.name,
    type: record.type,
    status: record.status,
    productName: record.productName,
    quantity: record.quantity,
    notes: record.notes,
    eventName: record.eventName,
    eventDate: record.eventDate
      ? record.eventDate.toISOString().slice(0, 10)
      : null,
    eventLocation: record.eventLocation,
    requestedAmountCents: record.requestedAmountCents,
    justification: record.justification,
    reviewNote: record.reviewNote,
    reviewedById: record.reviewedById,
    reviewedByName: record.reviewedBy?.name ?? null,
    reviewedAt: record.reviewedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Pedido vindo da Yampi: ids externos como string, status, atribuição
 *(cupom/profissional/representante, nulos quando o cupom ainda não foi
 * registrado), valores como string decimal, datas e itens. Nenhum dado do
 * comprador (nome, documento, endereço, telefone) existe aqui: o webhook
 * nem grava isso.
 */
export function serializeOrder(record: OrderRecord) {
  return {
    id: record.id,
    yampiOrderId: record.yampiOrderId.toString(),
    yampiOrderNumber: record.yampiOrderNumber,
    statusAlias: record.statusAlias,
    statusName: record.statusName,
    couponCode: record.coupon?.code ?? null,
    professionalId: record.professionalId,
    professionalName: record.professional?.user.name ?? null,
    representativeId: record.representativeId,
    representativeName: record.representative?.user.name ?? null,
    valueTotal: money(record.valueTotal),
    valueProducts: money(record.valueProducts),
    valueShipment: money(record.valueShipment),
    valueDiscount: money(record.valueDiscount),
    paidAt: record.paidAt?.toISOString() ?? null,
    orderedAt: record.orderedAt.toISOString(),
    items: record.items.map((item) => ({
      id: item.id,
      title: item.title,
      sku: item.sku,
      quantity: item.quantity,
      unitPrice: money(item.unitPrice),
    })),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Regra única de "pedido pago" (docs/ARQUITETURA.md, seção 4): paidAt
 * preenchido e status atual diferente de cancelled/refused. Dashboards,
 * totais e o filtro paidOnly usam exatamente esta cláusula.
 */
export const paidOrderWhere = {
  paidAt: { not: null },
  statusAlias: { notIn: ['cancelled', 'refused'] },
} satisfies Prisma.OrderWhereInput;
