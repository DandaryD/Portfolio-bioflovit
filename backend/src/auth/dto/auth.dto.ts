/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/auth/dto/auth.dto.ts
 * ------------------------------------------------------------
 * DTOs de entrada das rotas de autenticação (login e troca de senha).
 *
 * Papel no sistema: define o formato aceito no corpo das requisições e as
 * regras de validação aplicadas pelo ValidationPipe global antes de o
 * controller rodar. Campo fora do DTO é rejeitado (forbidNonWhitelisted).
 * O e-mail é normalizado (trim + minúsculas) antes de validar e de buscar,
 * para "o mesmo e-mail" significar a mesma coisa em todo o sistema.
 * ============================================================
 */

import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { NormalizedEmail } from '../../common/dto/transforms';

/**
 * Login: e-mail válido de até 254 caracteres e senha presente de até 128.
 * No login não se exige tamanho mínimo de senha além de não-vazia: a regra
 * de força vale na criação/troca, e exigir aqui só vazaria a política.
 */
export class LoginDto {
  @NormalizedEmail()
  @IsEmail({}, { message: 'E-mail inválido' })
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe a senha' })
  @MaxLength(128)
  password!: string;
}

/**
 * Troca de senha: atual presente e nova entre 8 e 128 caracteres (mesma
 * faixa da criação de usuários). A conferência da senha atual e a recusa de
 * repetir a mesma senha são regra do AuthService, não do DTO.
 */
export class ChangePasswordDto {
  @IsString()
  @MinLength(1, { message: 'Informe a senha atual' })
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(8, { message: 'A senha deve ter pelo menos 8 caracteres' })
  @MaxLength(128, { message: 'A senha deve ter no máximo 128 caracteres' })
  newPassword!: string;
}
