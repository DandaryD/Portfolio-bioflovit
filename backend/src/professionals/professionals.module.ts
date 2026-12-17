/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/professionals/professionals.module.ts
 * ------------------------------------------------------------
 * Módulo de profissionais de saúde.
 *
 * Papel no sistema: registra controller e service do recurso. O service
 * reaproveita as funções de atribuição de cupom (módulo de cupons) ao criar
 * o profissional já com cupom inicial e importa o módulo de e-mail para
 * enviar as boas-vindas com login e senha provisória no cadastro.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { ProfessionalsController } from './professionals.controller';
import { ProfessionalsService } from './professionals.service';

/** Registro mínimo do recurso: rotas + regras. Ver controller e service. */
@Module({
  imports: [MailModule],
  controllers: [ProfessionalsController],
  providers: [ProfessionalsService],
})
export class ProfessionalsModule {}
