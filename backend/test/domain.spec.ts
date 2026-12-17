/**
 * Testes de domínio do BioFlovit (sem banco, sem rede: Prisma é mock).
 *
 * Papel no sistema: trava as regras centrais de autorização e de negócio que
 * não dependem da Yampi — escopo de pedidos por papel (RBAC), dashboards,
 * propriedade de profissionais, atribuição tardia/correção de cupom, hash de
 * senha Argon2id e validação das variáveis de ambiente na subida da API.
 * Se um destes testes quebrar, alguma garantia de isolamento entre papéis
 * ou de segurança provavelmente regrediu.
 */
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../src/auth/auth.types';
import { hashPassword, verifyPassword } from '../src/auth/password';
import {
  attributeUnassignedOrders,
  detachMismatchedOrders,
} from '../src/coupons/coupon-attribution';
import { OrdersService, parseDateFilter } from '../src/orders/orders.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { ProfessionalsService } from '../src/professionals/professionals.service';
import { validateEnv } from '../src/config/env';

// Usuários autenticados fictícios, um por papel. Os IDs de perfil
// (representativeId/professionalId) são o que delimita o escopo de cada um;
// admin não tem perfil porque enxerga tudo.
const admin: AuthenticatedUser = {
  id: 'u-admin', name: 'Admin', email: 'a@e.com', role: 'ADMIN',
  representativeId: null, professionalId: null,
};
const rep: AuthenticatedUser = {
  id: 'u-rep', name: 'Rep', email: 'r@e.com', role: 'REPRESENTATIVE',
  representativeId: 'rep-1', professionalId: null,
};
const prof: AuthenticatedUser = {
  id: 'u-prof', name: 'Prof', email: 'p@e.com', role: 'PROFESSIONAL',
  representativeId: null, professionalId: 'prof-1',
};

// Escopo (filtro de leitura) de pedidos: é a primeira barreira do RBAC.
// Prova que admin não recebe filtro, que representante/profissional só veem
// os próprios pedidos e que perfil ausente falha fechado (erro), nunca
// vira "vê tudo". Também prova que filtro de data pura cobre o dia inteiro
// (00:00:00.000 a 23:59:59.999 UTC), para o painel não perder pedidos do dia.
describe('escopo de pedidos por papel', () => {
  const service = new OrdersService({} as PrismaService);
  it('admin vê tudo; representante e profissional só o seu', () => {
    expect(service.scope(admin)).toEqual({});
    expect(service.scope(rep)).toEqual({ representativeId: 'rep-1' });
    expect(service.scope(prof)).toEqual({ professionalId: 'prof-1' });
  });
  it('perfil ausente não vira acesso amplo', () => {
    expect(() => service.scope({ ...rep, representativeId: null })).toThrow();
    expect(() => service.scope({ ...prof, professionalId: null })).toThrow();
  });
  it('data pura cobre o dia inteiro', () => {
    expect(parseDateFilter('2026-12-12', 'from').toISOString()).toBe('2026-12-12T00:00:00.000Z');
    expect(parseDateFilter('2026-12-12', 'to').toISOString()).toBe('2026-12-12T23:59:59.999Z');
  });
});

// Dashboards com Prisma mockado: provam o contrato exato dos números.
// Admin: SOMENTE quantidade de profissionais e total vendido (2 chaves, nada
// além), somando apenas pedidos pagos (paidAt preenchido e status fora de
// cancelled/refused) e serializando Decimal como string com 2 casas.
// Representante: mesmos números restritos à própria carteira, com soma
// vazia virando "0.00" em vez de null.
describe('dashboards (mocks)', () => {
  it('admin: somente profissionais e total vendido dos pagos', async () => {
    const aggregate = jest.fn().mockResolvedValue({
      _sum: { valueTotal: new Prisma.Decimal('1234.5') },
    });
    const prisma = {
      professional: { count: jest.fn().mockResolvedValue(7) },
      order: { aggregate },
      $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    };
    const service = new OrdersService(prisma as unknown as PrismaService);
    const result = await service.adminDashboard();
    expect(result).toEqual({ professionalsCount: 7, totalSold: '1234.50' });
    expect(Object.keys(result)).toHaveLength(2);
    expect(aggregate.mock.calls[0]![0].where).toEqual({
      paidAt: { not: null },
      statusAlias: { notIn: ['cancelled', 'refused'] },
    });
  });

  it('representante: total só da própria carteira, soma vazia é 0.00', async () => {
    const aggregate = jest.fn().mockResolvedValue({
      _sum: { valueTotal: null },
      _count: { _all: 0 },
    });
    const prisma = {
      professional: { count: jest.fn().mockResolvedValue(2) },
      order: { aggregate },
      $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    };
    const service = new OrdersService(prisma as unknown as PrismaService);
    await expect(service.representativeDashboard(rep)).resolves.toEqual({
      professionalsCount: 2,
      paidOrdersCount: 0,
      totalSold: '0.00',
    });
    expect(JSON.stringify(aggregate.mock.calls[0]![0].where)).toContain('rep-1');
  });
});

// Propriedade e atribuição de cupom:
// - Representante não lê profissional de outro representante (e profissional
//   não lê outro profissional): a resposta é "não encontrado" (404), sem
//   revelar que o registro existe — não vaza pista para sondagem de IDs.
// - Registro tardio do cupom: pedidos já gravados com aquele promocode_id e
//   ainda sem dono (couponId null) ganham cupom/profissional/representante;
//   pedidos já atribuídos não são tocados.
// - Correção do yampiPromocodeId: pedidos vinculados ao cupom cujo
//   promocode_id não corresponde mais são desvinculados (voltam a sem dono),
//   em vez de manterem atribuição errada.
describe('propriedade e atribuição', () => {
  it('representante não lê profissional de outro (404, não pista)', async () => {
    const prisma = {
      professional: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'prof-9', representativeId: 'rep-2',
        }),
      },
    };
    const service = new ProfessionalsService(prisma as unknown as PrismaService);
    await expect(service.get(rep, 'prof-9')).rejects.toThrow(/não encontrado/);
    await expect(service.get(prof, 'prof-9')).rejects.toThrow(/não encontrado/);
  });

  it('registro tardio do cupom só atribui pedidos sem dono', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 3 });
    const tx = { order: { updateMany } } as unknown as Prisma.TransactionClient;
    await expect(
      attributeUnassignedOrders(tx, { id: 'c1', professionalId: 'p1', yampiPromocodeId: 555n }, 'r1'),
    ).resolves.toBe(3);
    expect(updateMany.mock.calls[0]![0]).toEqual({
      where: { promocodeId: 555n, couponId: null },
      data: { couponId: 'c1', professionalId: 'p1', representativeId: 'r1' },
    });
  });

  it('correção de ID desvincula pedidos que não correspondem mais', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = { order: { updateMany } } as unknown as Prisma.TransactionClient;
    await detachMismatchedOrders(tx, { id: 'c1', professionalId: 'p1', yampiPromocodeId: 777n });
    expect(updateMany.mock.calls[0]![0].where).toEqual({
      couponId: 'c1',
      NOT: { promocodeId: 777n },
    });
    expect(updateMany.mock.calls[0]![0].data).toEqual({
      couponId: null, professionalId: null, representativeId: null,
    });
  });
});

// Senha e ambiente:
// - Argon2id: o hash gerado tem prefixo $argon2id$, verifica a senha certa,
//   recusa a errada e trata hash malformado como falso (sem lançar exceção
//   que vazaria detalhe ou derrubaria o login).
// - validateEnv: padrões seguros (porta 3001, CORS só localhost) e recusas
//   na subida — segredo JWT curto, CORS curinga "*", integração Yampi pela
//   metade (alias sem credenciais) e ausência de DATABASE_URL. Falhar cedo
//   é melhor que subir inseguro.
describe('senha e ambiente', () => {
  it('Argon2id gera e verifica, e recusa senha errada', async () => {
    const hash = await hashPassword('senha-de-teste-123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(verifyPassword(hash, 'senha-de-teste-123')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'outra-senha')).resolves.toBe(false);
    await expect(verifyPassword('hash-invalido', 'x')).resolves.toBe(false);
  });

  const base = {
    DATABASE_URL: 'mysql://u:p@localhost:3306/bioflovit',
    JWT_SECRET: 'x'.repeat(40),
  };
  it('padrões: porta 3001 e CORS local', () => {
    const env = validateEnv({ ...base });
    expect(env.PORT).toBe(3001);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3000']);
  });
  it('recusa segredo curto, CORS curinga e Yampi pela metade', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'curto' })).toThrow(/JWT_SECRET/);
    expect(() => validateEnv({ ...base, CORS_ORIGINS: '*' })).toThrow(/CORS/);
    expect(() => validateEnv({ ...base, YAMPI_ALIAS: 'loja' })).toThrow(/YAMPI/);
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });
});
