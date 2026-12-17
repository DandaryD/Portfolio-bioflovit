/**
 * Testes das solicitações do profissional (amostra e bolsa de congresso).
 *
 * Papel no sistema: trava a regra de acesso mais sensível do módulo —
 * profissional cria e vê as próprias solicitações; SOMENTE o admin lista
 * todas e revisa (aprova/recusa/conclui); representante não tem acesso a
 * nenhuma rota (403 pelo RolesGuard), embora o representativeId fique
 * gravado como snapshot histórico do vínculo. Também trava a máquina de
 * estados e a validação de campos por tipo. Sem banco: Prisma é mock.
 */
import { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '../src/auth/auth.types';
import { ROLES_KEY } from '../src/auth/decorators';
import { RolesGuard } from '../src/auth/guards';
import type { PrismaService } from '../src/prisma/prisma.service';
import { RequestsController } from '../src/requests/requests.controller';
import {
  RequestsService,
  assertTransition,
  parseEventDate,
} from '../src/requests/requests.service';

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

// Registro de solicitação fictício no formato que o Prisma devolveria,
// incluindo as relações (profissional, representante, revisor) já incluídas.
function record(overrides: Record<string, unknown> = {}) {
  return {
    id: 'req-1',
    professionalId: 'prof-1',
    representativeId: 'rep-1',
    type: 'SAMPLE',
    status: 'PENDING',
    productName: 'BioFlovit 30 cápsulas',
    quantity: 5,
    notes: null,
    eventName: null,
    eventDate: null,
    eventLocation: null,
    requestedAmountCents: null,
    justification: null,
    reviewNote: null,
    reviewedById: null,
    reviewedAt: null,
    createdAt: new Date('2026-12-16T12:00:00Z'),
    updatedAt: new Date('2026-12-16T12:00:00Z'),
    professional: { user: { name: 'Dra. Ana' } },
    representative: { user: { name: 'Lucas' } },
    reviewedBy: null,
    ...overrides,
  };
}

// Prisma mockado: profissional conhecido, CRUD de solicitações em memória
// e $transaction que apenas resolve as operações (listagem paginada usa
// findMany + count na mesma transação).
function prismaMock() {
  return {
    professional: {
      findUnique: jest.fn().mockResolvedValue({ id: 'prof-1', representativeId: 'rep-1' }),
    },
    professionalRequest: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) =>
        record(data),
      ),
      findMany: jest.fn().mockResolvedValue([record()]),
      count: jest.fn().mockResolvedValue(1),
      findUnique: jest.fn().mockResolvedValue({ id: 'req-1', status: 'PENDING' }),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) =>
        record({ ...data, reviewedBy: { id: 'u-admin', name: 'Admin' } }),
      ),
    },
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
  };
}

// Cenários principais:
// - Criar SAMPLE grava produto/quantidade, nasce PENDING e copia o
//   representativeId do vínculo atual (snapshot: trocar de representante
//   depois não reescreve quem recebeu a solicitação); campos de congresso
//   ficam null.
// - Criar CONGRESS grava evento/local/justificativa e o valor em centavos
//   inteiros (nunca float), com a data do evento como data pura (UTC);
//   campos de amostra ficam null.
// - Validação por tipo: amostra exige produto e quantidade; bolsa exige
//   valor; data precisa ser real e no formato AAAA-MM-DD (30/02 não passa).
// - Escopo de leitura: admin sem filtro; profissional só as próprias.
// - Representante recebe 403 em listar/criar/revisar — provado tanto pelo
//   RolesGuard quanto pelos metadados de papéis das rotas (REPRESENTATIVE
//   não aparece em nenhuma).
// - Revisão do admin e máquina de estados: PENDING -> APPROVED/REJECTED,
//   APPROVED -> FULFILLED; saltos como PENDING -> FULFILLED ou reabrir
//   REJECTED/FULFILLED são recusados como transição inválida.
describe('solicitações do profissional', () => {
  it('cria amostra com snapshot do representante', async () => {
    const prisma = prismaMock();
    const service = new RequestsService(prisma as unknown as PrismaService);
    const result = await service.create(prof, {
      type: 'SAMPLE', productName: 'BioFlovit 30 cápsulas', quantity: 5,
    });
    expect(result.status).toBe('PENDING');
    expect(result.representativeId).toBe('rep-1');
    expect(prisma.professionalRequest.create.mock.calls[0]![0].data).toMatchObject({
      professionalId: 'prof-1', representativeId: 'rep-1',
      productName: 'BioFlovit 30 cápsulas', quantity: 5,
      eventName: null, requestedAmountCents: null,
    });
  });

  it('cria bolsa de congresso com valor em centavos e data válida', async () => {
    const prisma = prismaMock();
    const service = new RequestsService(prisma as unknown as PrismaService);
    await service.create(prof, {
      type: 'CONGRESS', eventName: 'Congresso de Nutrição',
      eventDate: '2027-03-10', eventLocation: 'São Paulo/SP',
      requestedAmountCents: 150000, justification: 'Atualização científica',
    });
    const data = prisma.professionalRequest.create.mock.calls[0]![0].data;
    expect(data.requestedAmountCents).toBe(150000);
    expect((data.eventDate as Date).toISOString()).toBe('2027-03-10T00:00:00.000Z');
    expect(data.productName).toBeNull();
  });

  it('valida campos obrigatórios por tipo e data real', async () => {
    const service = new RequestsService(prismaMock() as unknown as PrismaService);
    await expect(service.create(prof, { type: 'SAMPLE', quantity: 1 }))
      .rejects.toThrow(/produto/);
    await expect(service.create(prof, { type: 'SAMPLE', productName: 'X' }))
      .rejects.toThrow(/quantidade/);
    await expect(service.create(prof, {
      type: 'CONGRESS', eventName: 'E', eventDate: '2027-01-01',
    })).rejects.toThrow(/valor/);
    expect(() => parseEventDate('2026-02-30')).toThrow(/válida/);
    expect(() => parseEventDate('10/03/2027')).toThrow(/AAAA-MM-DD/);
  });

  it('escopo: admin tudo, profissional só as próprias', async () => {
    const prisma = prismaMock();
    const service = new RequestsService(prisma as unknown as PrismaService);
    expect(service.scope(admin)).toEqual({});
    expect(service.scope(prof)).toEqual({ professionalId: 'prof-1' });
    await service.list(prof, { page: 1, pageSize: 20 });
    const where = prisma.professionalRequest.findMany.mock.calls[0]![0].where;
    expect(JSON.stringify(where)).toContain('prof-1');
  });

  it('representante recebe 403 em listar, criar e revisar (RolesGuard)', () => {
    const guard = new RolesGuard(new Reflector());
    const contextFor = (handler: unknown) =>
      ({
        getHandler: () => handler,
        getClass: () => RequestsController,
        switchToHttp: () => ({ getRequest: () => ({ user: rep }) }),
      }) as never;
    for (const handler of [
      RequestsController.prototype.list,
      RequestsController.prototype.create,
      RequestsController.prototype.review,
    ]) {
      expect(() => guard.canActivate(contextFor(handler))).toThrow(
        /não tem acesso/,
      );
    }
    // E os metadados confirmam: representante não está em nenhuma rota.
    for (const handler of [
      RequestsController.prototype.list,
      RequestsController.prototype.create,
      RequestsController.prototype.review,
    ]) {
      const roles = Reflect.getMetadata(ROLES_KEY, handler) as string[];
      expect(roles).not.toContain('REPRESENTATIVE');
    }
  });

  it('admin aprova e conclui; transições inválidas são recusadas', async () => {
    const prisma = prismaMock();
    const service = new RequestsService(prisma as unknown as PrismaService);
    const approved = await service.review(admin, 'req-1', {
      status: 'APPROVED', reviewNote: 'Liberado',
    });
    expect(approved.status).toBe('APPROVED');
    expect(approved.reviewedByName).toBe('Admin');

    expect(() => assertTransition('PENDING', 'FULFILLED')).toThrow(/inválida/);
    expect(() => assertTransition('REJECTED', 'APPROVED')).toThrow(/inválida/);
    expect(() => assertTransition('FULFILLED', 'APPROVED')).toThrow(/inválida/);
    expect(() => assertTransition('APPROVED', 'REJECTED')).toThrow(/inválida/);
    expect(() => assertTransition('APPROVED', 'FULFILLED')).not.toThrow();

    prisma.professionalRequest.findUnique.mockResolvedValue({
      id: 'req-1', status: 'REJECTED',
    });
    await expect(service.review(admin, 'req-1', { status: 'APPROVED' }))
      .rejects.toThrow(/inválida/);
  });
});
