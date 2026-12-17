/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/professionals/professionals.service.ts
 * ------------------------------------------------------------
 * Regras de negócio dos profissionais de saúde.
 *
 * Papel no sistema: lista, cadastra, lê e edita profissionais mantendo os
 * vínculos que sustentam o sistema — cada profissional pertence à carteira
 * de um representante, tem login próprio (usuário PROFESSIONAL), WhatsApp,
 * especialidade, tipo de profissional e registro (conselho, número e UF,
 * sem exigir um conselho único para todas as categorias) e pode nascer com
 * o cupom inicial da Yampi já atribuindo vendas pendentes. Ao criar o
 * login, dispara o e-mail de boas-vindas com login e senha provisória
 * para o próprio e-mail do profissional (ver src/mail).
 *
 * Regras centrais: e-mail e registro únicos, representante só opera na
 * própria carteira (e nunca transfere profissional para outro), admin pode
 * transferir de carteira sem reescrever vendas passadas, desativar revoga
 * sessões e nada é excluído fisicamente.
 * ============================================================
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Prisma, RegistrationType } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { hashPassword } from '../auth/password';
import { requireProfessionalId, requireRepresentativeId } from '../common/access';
import { parseYampiId } from '../common/normalization';
import { pageArgs, paginate } from '../common/pagination';
import {
  professionalInclude,
  serializeProfessional,
} from '../common/serializers';
import {
  assertCouponAvailable,
  attributeUnassignedOrders,
} from '../coupons/coupon-attribution';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateProfessionalDto,
  ListProfessionalsDto,
  UpdateProfessionalDto,
  UpdateProfessionalProfileDto,
} from './dto/professional.dto';

/**
 * Service do recurso. Entradas: usuário autenticado + DTO validado. Saídas:
 * profissionais serializados com cupons. Erros: 404 fora do escopo, 409 para
 * e-mail/registro/cupom duplicados, 403 para transferência por representante.
 */
@Injectable()
export class ProfessionalsService {
  constructor(
    private readonly prisma: PrismaService,
    // Opcional para os testes de domínio poderem montar o service sem SMTP.
    @Optional() private readonly mail?: MailService,
  ) {}

  /**
   * Listagem escopada: representante é forçado à própria carteira e os
   * filtros pedidos (representante, ativo, busca por nome/e-mail/
   * especialidade/número de registro) só estreitam. Ordena por nome; página
   * e total na mesma transação.
   */
  async list(user: AuthenticatedUser, query: ListProfessionalsDto) {
    const filters: Prisma.ProfessionalWhereInput[] = [];
    // Escopo do papel primeiro; o filtro pedido só pode estreitar, nunca abrir.
    if (user.role === 'REPRESENTATIVE') {
      filters.push({ representativeId: requireRepresentativeId(user) });
    }
    if (query.representativeId) {
      filters.push({ representativeId: query.representativeId });
    }
    if (query.active !== undefined) {
      filters.push({ user: { active: query.active } });
    }
    if (query.search) {
      filters.push({
        OR: [
          { user: { name: { contains: query.search } } },
          { user: { email: { contains: query.search } } },
          { specialty: { contains: query.search } },
          { registrationNumber: { contains: query.search } },
        ],
      });
    }
    const where: Prisma.ProfessionalWhereInput =
      filters.length > 0 ? { AND: filters } : {};
    const [records, total] = await this.prisma.$transaction([
      this.prisma.professional.findMany({
        where,
        include: professionalInclude,
        orderBy: { user: { name: 'asc' } },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.professional.count({ where }),
    ]);
    return paginate(
      records.map(serializeProfessional),
      total,
      query.page,
      query.pageSize,
    );
  }

  /**
   * Cadastro completo e atômico: resolve o representante dono (forçado para
   * quem cadastra sendo representante; obrigatório e conferido para o
   * admin), valida e-mail, registro e cupom inicial livres, hasheia a senha
   * com Argon2id e cria usuário + perfil + cupom inicial numa transação,
   * atribuindo de imediato pedidos pendentes daquele promocode_id.
   */
  async create(user: AuthenticatedUser, dto: CreateProfessionalDto) {
    let representativeId: string;
    if (user.role === 'REPRESENTATIVE') {
      // Forçado: o representativeId do corpo não é consultado.
      representativeId = requireRepresentativeId(user);
    } else {
      if (!dto.representativeId) {
        throw new BadRequestException(
          'representativeId é obrigatório no cadastro pelo administrador',
        );
      }
      representativeId = dto.representativeId;
    }
    const representative = await this.prisma.representative.findUnique({
      where: { id: representativeId },
      select: { id: true },
    });
    if (!representative) {
      throw new NotFoundException('Representante não encontrado');
    }

    await this.assertEmailAvailable(dto.email);
    await this.assertRegistrationAvailable(
      dto.registrationType,
      dto.registrationNumber,
      dto.registrationState,
    );
    const coupon = dto.coupon
      ? {
          code: dto.coupon.code,
          yampiPromocodeId: parseYampiId(dto.coupon.yampiPromocodeId),
        }
      : null;
    if (coupon) {
      await assertCouponAvailable(
        this.prisma,
        coupon.code,
        coupon.yampiPromocodeId,
      );
    }

    const passwordHash = await hashPassword(dto.password);
    // Usuário, perfil, cupom inicial e atribuição de pedidos pendentes são
    // uma operação só: ou o cadastro existe inteiro, ou não existe.
    const id = await this.prisma.$transaction(async (tx) => {
      const professional = await tx.professional.create({
        data: {
          representative: { connect: { id: representativeId } },
          whatsapp: dto.whatsapp,
          specialty: dto.specialty,
          professionalType: dto.professionalType,
          registrationType: dto.registrationType,
          registrationNumber: dto.registrationNumber,
          registrationState: dto.registrationState,
          user: {
            create: {
              name: dto.name,
              email: dto.email,
              passwordHash,
              role: 'PROFESSIONAL' as const,
            },
          },
          ...(coupon ? { coupons: { create: coupon } } : {}),
        },
        include: { coupons: true },
      });
      const created = professional.coupons[0];
      if (created) {
        await attributeUnassignedOrders(tx, created, representativeId);
      }
      return professional.id;
    });
    // Boas-vindas com login e senha provisória, para o próprio e-mail do
    // profissional. Fora da transação e sem poder derrubar o cadastro:
    // sem SMTP ou com falha de envio, o status volta na resposta.
    const welcomeEmail = this.mail
      ? await this.mail.sendProfessionalWelcome({
          name: dto.name,
          email: dto.email,
          initialPassword: dto.password,
        })
      : 'not_configured';
    return {
      ...serializeProfessional(await this.findOrFail(id)),
      welcomeEmail,
    };
  }

  /** Leitura individual escopada (ver findVisible): fora do escopo, 404. */
  async get(user: AuthenticatedUser, id: string) {
    return serializeProfessional(await this.findVisible(user, id));
  }

  /**
   * Edição por admin ou representante dono, parcial e transacional. Troca de
   * e-mail e de registro exige os novos valores livres; transferência de
   * carteira é só do admin e vale daqui para frente (pedidos já atribuídos
   * guardam o representante da época da venda); desativar revoga sessões.
   */
  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateProfessionalDto,
  ) {
    const current = await this.findManaged(user, id);

    if (
      dto.representativeId !== undefined &&
      dto.representativeId !== current.representativeId
    ) {
      if (user.role !== 'ADMIN') {
        throw new ForbiddenException(
          'Representante não pode transferir profissional para outro representante',
        );
      }
      const representative = await this.prisma.representative.findUnique({
        where: { id: dto.representativeId },
        select: { id: true },
      });
      if (!representative) {
        throw new NotFoundException('Representante não encontrado');
      }
    }
    if (dto.email && dto.email !== current.user.email) {
      await this.assertEmailAvailable(dto.email);
    }
    const registrationType = dto.registrationType ?? current.registrationType;
    const registrationNumber =
      dto.registrationNumber ?? current.registrationNumber;
    const registrationState =
      dto.registrationState ?? current.registrationState;
    if (
      registrationType !== current.registrationType ||
      registrationNumber !== current.registrationNumber ||
      registrationState !== current.registrationState
    ) {
      await this.assertRegistrationAvailable(
        registrationType,
        registrationNumber,
        registrationState,
        id,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: current.userId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.email !== undefined ? { email: dto.email } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        },
      });
      await tx.professional.update({
        where: { id },
        data: {
          ...(dto.whatsapp !== undefined ? { whatsapp: dto.whatsapp } : {}),
          ...(dto.specialty !== undefined ? { specialty: dto.specialty } : {}),
          ...(dto.professionalType !== undefined
            ? { professionalType: dto.professionalType }
            : {}),
          registrationType,
          registrationNumber,
          registrationState,
          // Transferência pelo admin muda a carteira daqui para frente.
          // Pedidos já atribuídos guardam o representante da época da venda.
          ...(dto.representativeId !== undefined
            ? { representativeId: dto.representativeId }
            : {}),
        },
      });
      if (dto.active === false) {
        await tx.refreshSession.updateMany({
          where: { userId: current.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });
    return serializeProfessional(await this.findOrFail(id));
  }

  /**
   * Próprio perfil do profissional logado: nome, WhatsApp e especialidade,
   * resolvidos do usuário autenticado, nunca de id vindo do corpo.
   */
  async updateOwnProfile(
    user: AuthenticatedUser,
    dto: UpdateProfessionalProfileDto,
  ) {
    const id = requireProfessionalId(user);
    await this.prisma.$transaction(async (tx) => {
      if (dto.name !== undefined) {
        await tx.user.update({ where: { id: user.id }, data: { name: dto.name } });
      }
      if (dto.whatsapp !== undefined || dto.specialty !== undefined) {
        await tx.professional.update({
          where: { id },
          data: {
            ...(dto.whatsapp !== undefined ? { whatsapp: dto.whatsapp } : {}),
            ...(dto.specialty !== undefined
              ? { specialty: dto.specialty }
              : {}),
          },
        });
      }
    });
    return serializeProfessional(await this.findOrFail(id));
  }

  /** Busca com o include do serializador ou lança 404. */
  private async findOrFail(id: string) {
    const record = await this.prisma.professional.findUnique({
      where: { id },
      include: professionalInclude,
    });
    if (!record) {
      throw new NotFoundException('Profissional de saúde não encontrado');
    }
    return record;
  }

  /** Admin, representante dono ou o próprio profissional. Fora disso, 404. */
  private async findVisible(user: AuthenticatedUser, id: string) {
    const record = await this.findOrFail(id);
    const visible =
      user.role === 'ADMIN' ||
      (user.role === 'REPRESENTATIVE' &&
        record.representativeId === requireRepresentativeId(user)) ||
      (user.role === 'PROFESSIONAL' && record.id === requireProfessionalId(user));
    if (!visible) {
      throw new NotFoundException('Profissional de saúde não encontrado');
    }
    return record;
  }

  /** Quem pode editar: admin ou representante dono. */
  private async findManaged(user: AuthenticatedUser, id: string) {
    const record = await this.findOrFail(id);
    if (
      user.role === 'REPRESENTATIVE' &&
      record.representativeId !== requireRepresentativeId(user)
    ) {
      throw new NotFoundException('Profissional de saúde não encontrado');
    }
    return record;
  }

  /**
   * Pré-checagem de e-mail único entre todos os usuários (409 amigável); a
   * constraint do banco garante o mesmo em corrida, via filtro global.
   */
  private async assertEmailAvailable(email: string): Promise<void> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Já existe um usuário com este e-mail');
    }
  }

  /**
   * Pré-checagem do registro único (tipo de conselho + número normalizado +
   * UF), com exceção do próprio profissional ao editar. É o que impede o
   * mesmo profissional cadastrado duas vezes com grafias diferentes do
   * número (com/sem ponto e espaço).
   */
  private async assertRegistrationAvailable(
    registrationType: RegistrationType,
    registrationNumber: string,
    registrationState: string,
    exceptId?: string,
  ): Promise<void> {
    const existing = await this.prisma.professional.findUnique({
      where: {
        registrationType_registrationNumber_registrationState: {
          registrationType,
          registrationNumber,
          registrationState,
        },
      },
      select: { id: true },
    });
    if (existing && existing.id !== exceptId) {
      throw new ConflictException(
        'Já existe um profissional com este registro (conselho, número e UF)',
      );
    }
  }
}
