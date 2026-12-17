/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/mail/mail.module.ts
 * ------------------------------------------------------------
 * Módulo de e-mail transacional.
 *
 * Papel no sistema: registra e exporta o MailService (boas-vindas ao
 * profissional) para o módulo de profissionais consumir no cadastro.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { MailService } from './mail.service';

/** Registro mínimo: provider exportado para quem cadastra profissionais. */
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
