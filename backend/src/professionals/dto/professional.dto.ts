/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/professionals/dto/professional.dto.ts
 * ------------------------------------------------------------
 * DTOs de entrada das rotas de profissionais de saúde.
 *
 * Papel no sistema: formato e validação de listagem, cadastro (com cupom
 * inicial aninhado opcional), edição por admin/representante e edição do
 * próprio perfil. Tipo de profissional e tipo de registro são enums do
 * schema Prisma, validados como tal; WhatsApp, especialidade, número e UF
 * do registro usam os campos comuns normalizados.
 *
 * O desenho dos DTOs já impõe parte do RBAC: o perfil próprio não tem
 * e-mail, registro, carteira nem ativo para o profissional alterar.
 * ============================================================
 */

import { ProfessionalType, RegistrationType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import {
  CouponCodeField,
  EmailField,
  NameField,
  PasswordField,
  RegistrationNumberField,
  RegistrationStateField,
  SpecialtyField,
  WhatsappField,
  YampiIdField,
} from '../../common/dto/fields';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { QueryBoolean } from '../../common/dto/transforms';

/**
 * Listagem: paginação/busca padrão + filtros opcionais de ativo e de
 * representante. Para representante logado, o filtro nunca abre a carteira.
 */
export class ListProfessionalsDto extends PaginationQueryDto {
  @IsOptional()
  @QueryBoolean()
  @IsBoolean({ message: 'active deve ser true ou false' })
  active?: boolean;

  @IsOptional()
  @IsUUID('all', { message: 'representativeId inválido' })
  representativeId?: string;
}

/**
 * Cupom inicial do cadastro: código e promocode_id do cupom já criado na
 * Yampi. Opcional porque dá para cadastrar o profissional primeiro e
 * registrar o cupom depois (as vendas pendentes são atribuídas então).
 */
export class InitialCouponDto {
  @CouponCodeField()
  code!: string;

  @YampiIdField()
  yampiPromocodeId!: string;
}

/**
 * Cadastro completo: identidade e login (nome, e-mail, senha inicial),
 * contato e atuação (WhatsApp, especialidade), classificação (tipo de
 * profissional) e registro (conselho, número, UF), além de representante
 * dono e cupom inicial opcionais conforme quem cadastra.
 */
export class CreateProfessionalDto {
  @NameField()
  name!: string;

  @EmailField()
  email!: string;

  @PasswordField()
  password!: string;

  @WhatsappField()
  whatsapp!: string;

  @SpecialtyField()
  specialty!: string;

  @IsEnum(ProfessionalType, { message: 'Tipo de profissional inválido' })
  professionalType!: ProfessionalType;

  @IsEnum(RegistrationType, { message: 'Tipo de registro inválido' })
  registrationType!: RegistrationType;

  @RegistrationNumberField()
  registrationNumber!: string;

  @RegistrationStateField()
  registrationState!: string;

  /**
   * Obrigatório para o admin; para o representante é ignorado e forçado para
   * ele mesmo — ninguém cadastra profissional na carteira de outro.
   */
  @IsOptional()
  @IsUUID('all', { message: 'representativeId inválido' })
  representativeId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InitialCouponDto)
  coupon?: InitialCouponDto;
}

/**
 * Edição por admin/representante dono: tudo opcional (PATCH parcial),
 * incluindo transferência de carteira e ativo — cuja permissão fina (só
 * admin transfere) é regra do service, não do DTO.
 */
export class UpdateProfessionalDto {
  @IsOptional()
  @NameField()
  name?: string;

  @IsOptional()
  @EmailField()
  email?: string;

  @IsOptional()
  @WhatsappField()
  whatsapp?: string;

  @IsOptional()
  @SpecialtyField()
  specialty?: string;

  @IsOptional()
  @IsEnum(ProfessionalType, { message: 'Tipo de profissional inválido' })
  professionalType?: ProfessionalType;

  @IsOptional()
  @IsEnum(RegistrationType, { message: 'Tipo de registro inválido' })
  registrationType?: RegistrationType;

  @IsOptional()
  @RegistrationNumberField()
  registrationNumber?: string;

  @IsOptional()
  @RegistrationStateField()
  registrationState?: string;

  /** Transferência de carteira: só o admin. */
  @IsOptional()
  @IsUUID('all', { message: 'representativeId inválido' })
  representativeId?: string;

  @IsOptional()
  @IsBoolean({ message: 'active deve ser true ou false' })
  active?: boolean;
}

/**
 * Próprio perfil: nome, WhatsApp e especialidade. Fronteira do que o
 * profissional muda de si mesmo sem passar por admin/representante.
 */
export class UpdateProfessionalProfileDto {
  @IsOptional()
  @NameField()
  name?: string;

  @IsOptional()
  @WhatsappField()
  whatsapp?: string;

  @IsOptional()
  @SpecialtyField()
  specialty?: string;
}
