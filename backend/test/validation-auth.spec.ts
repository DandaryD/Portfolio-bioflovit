/**
 * Testes de validação de DTOs e de refresh token (sem banco: mocks).
 *
 * Papel no sistema: trava o contrato de entrada da API (o que o frontend
 * pode enviar e como é normalizado antes de gravar) e o ciclo de vida da
 * sessão de refresh rotativo. São as duas superfícies onde um descuido vira
 * cadastro inconsistente ou sessão roubável.
 */
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import { AuthService, hashRefreshToken } from '../src/auth/auth.service';
import { PaginationQueryDto } from '../src/common/dto/pagination-query.dto';
import type { AppEnv } from '../src/config/env';
import { ListOrdersDto } from '../src/orders/dto/order.dto';
import type { PrismaService } from '../src/prisma/prisma.service';
import {
  CreateProfessionalDto,
  UpdateProfessionalDto,
} from '../src/professionals/dto/professional.dto';

// Helper: instancia o DTO a partir de objeto puro (como chega do JSON) e
// valida com whitelist + forbidNonWhitelisted — o mesmo rigor do pipe global
// da API: campo desconhecido é erro, não é ignorado silenciosamente.
async function errorsOf<T extends object>(cls: new () => T, plain: object) {
  const dto = plainToInstance(cls, plain);
  return { dto, errors: await validate(dto, { whitelist: true, forbidNonWhitelisted: true }) };
}

// DTOs: provam normalização e recusas do cadastro de profissional.
// - Nutricionista com CRN é aceita: CRM não é universal; cada categoria usa
//   seu conselho (professionalType + registrationType/Number/State).
// - Normalização: nome sem espaços duplicados, e-mail minúsculo, WhatsApp
//   só dígitos com DDI 55, número de registro só dígitos, UF maiúscula e
//   código de cupom maiúsculo sem espaços — o banco guarda forma canônica.
// - Recusas: UF inexistente, senha curta, campo desconhecido (ex.: tentar
//   injetar role=ADMIN no cadastro) e cupom incompleto (código sem o
//   yampiPromocodeId, que é a chave de atribuição das vendas).
// - PATCH aceita campos cadastrais + active (desativar sem excluir).
// - Paginação: pageSize até 100; status de pedido é texto livre porque o
//   alias vem da Yampi e pode ganhar valores novos sem quebrar a API.
describe('DTOs e premissas de integração do frontend', () => {
  it('nutricionista com CRN é aceita e normalizada, sem CRM universal', async () => {
    const { dto, errors } = await errorsOf(CreateProfessionalDto, {
      name: '  Ana   Souza ',
      email: 'ANA@Exemplo.com',
      password: '12345678',
      whatsapp: '(11) 98765-4321',
      specialty: 'Nutrição clínica',
      professionalType: 'NUTRITIONIST',
      registrationType: 'CRN',
      registrationNumber: '123.456',
      registrationState: 'sp',
      coupon: { code: ' ana10 ', yampiPromocodeId: '555' },
    });
    expect(errors).toEqual([]);
    expect(dto.name).toBe('Ana Souza');
    expect(dto.email).toBe('ana@exemplo.com');
    expect(dto.whatsapp).toBe('5511987654321');
    expect(dto.registrationNumber).toBe('123456');
    expect(dto.registrationState).toBe('SP');
    expect(dto.coupon?.code).toBe('ANA10');
  });

  it('UF inválida, senha curta, campo desconhecido e cupom incompleto falham', async () => {
    const base = {
      name: 'Ana Souza', email: 'ana@e.com', password: '12345678',
      whatsapp: '5511987654321', specialty: 'Nutrição',
      professionalType: 'NUTRITIONIST', registrationType: 'CRN',
      registrationNumber: '123', registrationState: 'SP',
    };
    expect((await errorsOf(CreateProfessionalDto, { ...base, registrationState: 'XX' })).errors.length).toBeGreaterThan(0);
    expect((await errorsOf(CreateProfessionalDto, { ...base, password: 'curta' })).errors.length).toBeGreaterThan(0);
    expect((await errorsOf(CreateProfessionalDto, { ...base, role: 'ADMIN' })).errors.length).toBeGreaterThan(0);
    expect((await errorsOf(CreateProfessionalDto, { ...base, coupon: { code: 'ANA10' } })).errors.length).toBeGreaterThan(0);
  });

  it('PATCH de profissional aceita campos cadastrais + active', async () => {
    const { errors } = await errorsOf(UpdateProfessionalDto, {
      name: 'Ana Souza', specialty: 'Nutrição esportiva',
      professionalType: 'NUTRITIONIST', registrationType: 'CRN',
      registrationNumber: '123456', registrationState: 'RJ', active: false,
    });
    expect(errors).toEqual([]);
  });

  it('pageSize=100 aceito, 101 recusado; status de pedido é texto livre', async () => {
    expect((await errorsOf(PaginationQueryDto, { page: '2', pageSize: '100' })).errors).toEqual([]);
    expect((await errorsOf(PaginationQueryDto, { pageSize: '101' })).errors.length).toBeGreaterThan(0);
    const { dto, errors } = await errorsOf(ListOrdersDto, {
      status: 'qualquer_alias_yampi', paidOnly: 'true', dateFrom: '2026-12-01',
    });
    expect(errors).toEqual([]);
    expect(dto.paidOnly).toBe(true);
  });
});

// Refresh rotativo: cada uso válido revoga o token apresentado e emite um
// novo (rotação), gravando no banco apenas o hash SHA-256 do token — o
// token puro só existe no cookie HttpOnly. Reuso de token já revogado é
// tratado como roubo: derruba TODAS as sessões do usuário. Sessão expirada
// ou token ausente são recusados. O setup monta Prisma/JWT/Config mocks
// para exercitar só a lógica do AuthService.
describe('refresh rotativo (mocks)', () => {
  function setup(session: Record<string, unknown> | null) {
    const tx = {
      refreshSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      refreshSession: {
        findUnique: jest.fn().mockResolvedValue(session),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1', name: 'Ana', email: 'ana@e.com', passwordHash: 'h',
          role: 'PROFESSIONAL', active: true,
          representative: null, professional: { id: 'prof-1' },
        }),
      },
      $transaction: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      { signAsync: jest.fn().mockResolvedValue('access-token') } as unknown as JwtService,
      { get: () => 7 } as unknown as ConfigService<AppEnv, true>,
    );
    return { prisma, tx, service };
  }

  it('uso válido revoga o token apresentado e emite outro, só com hash no banco', async () => {
    const { tx, service } = setup({
      id: 's1', userId: 'u1', revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const result = await service.refresh('token-antigo');
    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).not.toBe('token-antigo');
    expect(result.user.professionalId).toBe('prof-1');
    expect(tx.refreshSession.updateMany.mock.calls[0]![0].where).toEqual({
      id: 's1', revokedAt: null,
    });
    const stored = tx.refreshSession.create.mock.calls[0]![0].data.tokenHash;
    expect(stored).toBe(hashRefreshToken(result.refreshToken));
    expect(stored).not.toContain(result.refreshToken);
  });

  it('reuso de token revogado derruba todas as sessões', async () => {
    const { prisma, service } = setup({
      id: 's1', userId: 'u1', revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await expect(service.refresh('token-roubado')).rejects.toThrow(/inválida/);
    expect(prisma.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', revokedAt: null } }),
    );
  });

  it('sessão expirada ou ausente é recusada', async () => {
    const { service } = setup({
      id: 's1', userId: 'u1', revokedAt: null,
      expiresAt: new Date(Date.now() - 1000),
    });
    await expect(service.refresh('x')).rejects.toThrow(/expirada/);
    await expect(service.refresh(undefined)).rejects.toThrow();
  });
});
