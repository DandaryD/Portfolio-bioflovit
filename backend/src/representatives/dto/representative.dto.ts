/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/representatives/dto/representative.dto.ts
 * ------------------------------------------------------------
 * DTOs de entrada das rotas de representantes.
 *
 * Papel no sistema: formato e validação de listagem, criação, edição pelo
 * admin e edição do próprio perfil. Reaproveita os campos comuns (nome,
 * e-mail, senha, WhatsApp) para a regra ser idêntica à dos demais cadastros.
 * O que não está no DTO não entra: por exemplo, o DTO do próprio perfil não
 * tem e-mail nem ativo, então o representante não altera o que é do admin.
 * ============================================================
 */

import { IsBoolean, IsOptional } from 'class-validator';
import {
  EmailField,
  NameField,
  PasswordField,
  WhatsappField,
} from '../../common/dto/fields';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { QueryBoolean } from '../../common/dto/transforms';

/**
 * Listagem: paginação/busca padrão + filtro opcional de ativo, convertido de
 * texto da query para booleano antes de validar.
 */
export class ListRepresentativesDto extends PaginationQueryDto {
  @IsOptional()
  @QueryBoolean()
  @IsBoolean({ message: 'active deve ser true ou false' })
  active?: boolean;
}

/**
 * Criação pelo admin: nome, e-mail, senha inicial (8 a 128) e WhatsApp
 * opcional. O papel não vem do corpo: é fixado como REPRESENTATIVE no
 * service, sem chance de mass assignment.
 */
export class CreateRepresentativeDto {
  @NameField()
  name!: string;

  @EmailField()
  email!: string;

  @PasswordField()
  password!: string;

  @IsOptional()
  @WhatsappField()
  whatsapp?: string;
}

/**
 * Edição pelo admin: tudo opcional (PATCH parcial). WhatsApp aceita null
 * para limpar o número; ausente mantém. active liga/desliga o acesso.
 */
export class UpdateRepresentativeDto {
  @IsOptional()
  @NameField()
  name?: string;

  @IsOptional()
  @EmailField()
  email?: string;

  /** null limpa o WhatsApp; ausente mantém. */
  @IsOptional()
  @WhatsappField()
  whatsapp?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'active deve ser true ou false' })
  active?: boolean;
}

/**
 * Próprio perfil: apenas nome e WhatsApp. É a fronteira do que o
 * representante pode mudar de si mesmo sem passar pelo admin.
 */
export class UpdateRepresentativeProfileDto {
  @IsOptional()
  @NameField()
  name?: string;

  @IsOptional()
  @WhatsappField()
  whatsapp?: string | null;
}
