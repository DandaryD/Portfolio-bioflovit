/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/representatives/representatives.service.ts
 * ------------------------------------------------------------
 * Regras de negócio dos representantes.
 *
 * Papel no sistema: lista, cria, lê e edita representantes, sempre separando
 * o que é do usuário (nome, e-mail, senha, ativo, papel) do que é do perfil
 * (WhatsApp e carteira de profissionais). A senha inicial vira hash
 * Argon2id aqui e nunca é devolvida; a saída é sempre o serializador.
 *
 * Regras centrais: e-mail único entre TODOS os usuários (admin,
 * representante e profissional compartilham o login), representante só
 * enxerga a si mesmo, desativar revoga as sessões e nada é excluído
 * fisicamente — histórico comercial permanece íntegro.
 * ============================================================
 */

import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { hashPassword } from '../auth/password';
import { requireRepresentativeId } from '../common/access';
import { pageArgs, paginate } from '../common/pagination';
import {
  representativeInclude,
  serializeRepresentative,
} from '../common/serializers';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateRepresentativeDto,
  ListRepresentativesDto,
  UpdateRepresentativeDto,
  UpdateRepresentativeProfileDto,
} from './dto/representative.dto';

/**
 * Service do recurso. Recebe DTOs já validados/normalizados e o usuário
 * autenticado quando o escopo depende de quem pede; devolve objetos
 * serializados prontos para o JSON da API.
 */
@Injectable()
export class RepresentativesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Listagem do admin: filtro opcional de ativo e busca por nome/e-mail,
   * ordenada por nome. Página e total são buscados na mesma transação para
   * descreverem o mesmo instante. Entrada: query paginada. Saída: envelope
   * { data, meta } com a contagem de profissionais de cada carteira.
   */
  async list(query: ListRepresentativesDto) {
    const where: Prisma.RepresentativeWhereInput = {
      user: {
        ...(query.active !== undefined ? { active: query.active } : {}),
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search } },
                { email: { contains: query.search } },
              ],
            }
          : {}),
      },
    };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.representative.findMany({
        where,
        include: representativeInclude,
        orderBy: { user: { name: 'asc' } },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.representative.count({ where }),
    ]);
    return paginate(
      records.map(serializeRepresentative),
      total,
      query.page,
      query.pageSize,
    );
  }

  /**
   * Criação pelo admin: confere e-mail livre (409 se ocupado), hasheia a
   * senha inicial e cria usuário (role REPRESENTATIVE) + perfil numa escrita
   * aninhada do Prisma — ou nasce inteiro, ou não nasce. WhatsApp é opcional
   * e já chega normalizado (dígitos com código do país).
   */
  async create(dto: CreateRepresentativeDto) {
    await this.assertEmailAvailable(dto.email);
    const passwordHash = await hashPassword(dto.password);
    const record = await this.prisma.representative.create({
      data: {
        whatsapp: dto.whatsapp ?? null,
        user: {
          create: {
            name: dto.name,
            email: dto.email,
            passwordHash,
            role: 'REPRESENTATIVE',
          },
        },
      },
      include: representativeInclude,
    });
    return serializeRepresentative(record);
  }

  /** Admin vê qualquer um; representante, só a si. O resto é 404, não pista. */
  /**
   * Leitura individual com escopo: admin lê qualquer um; representante só o
   * próprio id. Fora do escopo é 404, igual a inexistente, para não revelar
   * quem está cadastrado.
   */
  async get(user: AuthenticatedUser, id: string) {
    if (user.role === 'REPRESENTATIVE' && requireRepresentativeId(user) !== id) {
      throw new NotFoundException('Representante não encontrado');
    }
    return serializeRepresentative(await this.findOrFail(id));
  }

  /**
   * Edição pelo admin, parcial e transacional: campos ausentes mantêm o
   * valor, WhatsApp null limpa o número, troca de e-mail exige o novo livre
   * e desativar (active=false) revoga todas as sessões do representante na
   * mesma transação. Reativar não restaura sessão antiga: ele entra de novo.
   */
  async update(id: string, dto: UpdateRepresentativeDto) {
    const current = await this.findOrFail(id);
    if (dto.email && dto.email !== current.user.email) {
      await this.assertEmailAvailable(dto.email);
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
      if (dto.whatsapp !== undefined) {
        await tx.representative.update({
          where: { id },
          data: { whatsapp: dto.whatsapp },
        });
      }
      if (dto.active === false) {
        // Desativar derruba as sessões; o histórico permanece.
        await tx.refreshSession.updateMany({
          where: { userId: current.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });
    return serializeRepresentative(await this.findOrFail(id));
  }

  /**
   * Edição do próprio perfil pelo representante logado: só nome e WhatsApp,
   * resolvidos a partir do usuário autenticado (nunca de id do corpo).
   */
  async updateOwnProfile(
    user: AuthenticatedUser,
    dto: UpdateRepresentativeProfileDto,
  ) {
    const id = requireRepresentativeId(user);
    await this.prisma.$transaction(async (tx) => {
      if (dto.name !== undefined) {
        await tx.user.update({ where: { id: user.id }, data: { name: dto.name } });
      }
      if (dto.whatsapp !== undefined) {
        await tx.representative.update({
          where: { id },
          data: { whatsapp: dto.whatsapp },
        });
      }
    });
    return serializeRepresentative(await this.findOrFail(id));
  }

  /**
   * Busca com o include padrão do serializador ou lança 404. Centraliza a
   * mensagem e o formato de leitura usados por get/update/updateOwnProfile.
   */
  private async findOrFail(id: string) {
    const record = await this.prisma.representative.findUnique({
      where: { id },
      include: representativeInclude,
    });
    if (!record) throw new NotFoundException('Representante não encontrado');
    return record;
  }

  /**
   * Pré-checagem de e-mail único com erro amigável (409). A garantia final é
   * a constraint do banco: se duas criações correrem juntas, o filtro global
   * traduz o P2002 para o mesmo 409.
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
}
