/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/mail/mail.service.ts
 * ------------------------------------------------------------
 * E-mail transacional de boas-vindas do profissional de saúde.
 *
 * Papel no sistema: quando o representante (ou o admin) cria o login do
 * profissional, este serviço envia para o próprio e-mail de login dele a
 * mensagem com endereço da plataforma, e-mail e senha provisória, com
 * orientação de trocar a senha no primeiro acesso. O envio usa SMTP
 * configurável por variáveis de ambiente (nodemailer).
 *
 * Regras centrais: a senha provisória só existe em memória durante o
 * cadastro e dentro do e-mail — nunca é logada nem persistida em texto
 * puro (no banco fica só o hash Argon2id); sem SMTP configurado o envio
 * é pulado com log; falha de envio nunca desfaz o cadastro, apenas volta
 * como status para quem chamou.
 * ============================================================
 */

import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { AppEnv } from '../config/env';

/** Resultado do envio: enviado, SMTP ausente ou falha (cadastro mantido). */
export type WelcomeEmailStatus = 'sent' | 'not_configured' | 'failed';

/** Contrato mínimo do transporte de e-mail (facilita o mock nos testes). */
export interface MailTransport {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<unknown>;
}

/** Fábrica do transporte a partir das opções SMTP validadas. */
export type MailTransportFactory = (options: {
  host: string;
  port: number;
  secure: boolean;
  auth?: { user: string; pass: string };
}) => MailTransport;

/** Token para injetar um transporte falso nos testes. */
export const MAIL_TRANSPORT_FACTORY = 'MAIL_TRANSPORT_FACTORY';

/** Escapa valores interpolados no HTML para não quebrar a mensagem. */
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Serviço de e-mail. Entrada: nome, e-mail de login e senha provisória do
 * profissional recém-criado. Saída: status do envio, sem lançar exceção.
 * O transporte é criado uma única vez, sob demanda, a partir do ambiente.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transport: MailTransport | null = null;

  constructor(
    private readonly config: ConfigService<AppEnv, true>,
    @Optional()
    @Inject(MAIL_TRANSPORT_FACTORY)
    private readonly transportFactory?: MailTransportFactory,
  ) {}

  /** Transporte SMTP preguiçoso; null quando SMTP_HOST/MAIL_FROM faltam. */
  private getTransport(): MailTransport | null {
    const host = this.config.get('SMTP_HOST', { infer: true });
    const from = this.config.get('MAIL_FROM', { infer: true });
    if (!host || !from) return null;
    if (!this.transport) {
      const user = this.config.get('SMTP_USER', { infer: true });
      const pass = this.config.get('SMTP_PASSWORD', { infer: true });
      const factory: MailTransportFactory =
        this.transportFactory ??
        ((options) => createTransport(options) as MailTransport);
      this.transport = factory({
        host,
        port: this.config.get('SMTP_PORT', { infer: true }),
        secure: this.config.get('SMTP_SECURE', { infer: true }),
        ...(user && pass ? { auth: { user, pass } } : {}),
      });
    }
    return this.transport;
  }

  /**
   * Boas-vindas ao profissional recém-cadastrado, para o próprio e-mail de
   * login dele, com a senha inicial definida no cadastro.
   */
  async sendProfessionalWelcome(input: {
    name: string;
    email: string;
    initialPassword: string;
  }): Promise<WelcomeEmailStatus> {
    const transport = this.getTransport();
    const from = this.config.get('MAIL_FROM', { infer: true });
    if (!transport || !from) {
      this.logger.warn(
        'E-mail de boas-vindas não enviado: SMTP não configurado (SMTP_HOST/MAIL_FROM).',
      );
      return 'not_configured';
    }
    const appUrl = this.config.get('APP_URL', { infer: true });
    const name = input.name.trim();
    const subject = 'Bem-vindo(a) ao BioFlovit — seus dados de acesso';
    // Texto definido pelo Sudo em 2026-12-17; preencher só nome, e-mail,
    // senha provisória e link da plataforma.
    const text = [
      `Olá, ${name}! Seja bem-vindo ao BioFlovit!`,
      '',
      'Seu acesso à plataforma BioFlovit foi criado com sucesso.',
      '',
      'Confira abaixo seus dados de acesso:',
      '',
      `E-mail: ${input.email}`,
      `Senha provisória: ${input.initialPassword}`,
      '',
      `Acesse a plataforma: ${appUrl}`,
      '',
      'Importante: Por segurança, recomendamos que altere sua senha provisória no primeiro acesso.',
      '',
      'A partir de agora, você já pode acessar sua conta e utilizar os recursos disponíveis na plataforma.',
      '',
      'Em caso de dúvidas ou dificuldades para entrar, entre em contato com nossa equipe.',
      '',
      'Equipe BioFlovit',
    ].join('\n');
    const html = [
      `<p>Olá, ${escapeHtml(name)}! Seja bem-vindo ao BioFlovit!</p>`,
      '<p>Seu acesso à plataforma BioFlovit foi criado com sucesso.</p>',
      '<p>Confira abaixo seus dados de acesso:</p>',
      `<p>E-mail: ${escapeHtml(input.email)}<br>Senha provisória: ${escapeHtml(input.initialPassword)}</p>`,
      `<p>Acesse a plataforma: <a href="${escapeHtml(appUrl)}">${escapeHtml(appUrl)}</a></p>`,
      '<p>Importante: Por segurança, recomendamos que altere sua senha provisória no primeiro acesso.</p>',
      '<p>A partir de agora, você já pode acessar sua conta e utilizar os recursos disponíveis na plataforma.</p>',
      '<p>Em caso de dúvidas ou dificuldades para entrar, entre em contato com nossa equipe.</p>',
      '<p>Equipe BioFlovit</p>',
    ].join('\n');
    try {
      await transport.sendMail({
        from,
        to: input.email,
        subject,
        text,
        html,
      });
      this.logger.log('E-mail de boas-vindas enviado ao profissional.');
      return 'sent';
    } catch {
      // Sem detalhe do erro com conteúdo da mensagem: nunca logar a senha.
      this.logger.warn(
        'Falha ao enviar e-mail de boas-vindas ao profissional; cadastro mantido.',
      );
      return 'failed';
    }
  }
}
