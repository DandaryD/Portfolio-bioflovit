/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: test/mail.spec.ts
 * ------------------------------------------------------------
 * Testes do e-mail de boas-vindas do profissional, com transporte SMTP
 * falso: conferem destinatário, assunto e texto aprovado (nome, login,
 * senha provisória e link), que a senha nunca aparece em log, que sem
 * SMTP o cadastro segue e que falha de envio não derruba a criação.
 * ============================================================
 */

import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../src/config/env';
import { MailService } from '../src/mail/mail.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { ProfessionalsService } from '../src/professionals/professionals.service';

const SENHA = 'Senha-Inicial-123';

function configStub(values: Record<string, unknown>) {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<AppEnv, true>;
}

const smtpConfig = {
  SMTP_HOST: 'smtp.exemplo.com',
  SMTP_PORT: 587,
  SMTP_SECURE: false,
  SMTP_USER: 'usuario-smtp',
  SMTP_PASSWORD: 'segredo-smtp',
  MAIL_FROM: 'BioFlovit <nao-responda@exemplo.com>',
  APP_URL: 'https://sistema.exemplo.com',
};

describe('e-mail de boas-vindas do profissional', () => {
  afterEach(() => jest.restoreAllMocks());

  it('envia para o e-mail de login com assunto, login, senha inicial e endereço', async () => {
    const sendMail = jest.fn().mockResolvedValue({ messageId: '1' });
    const factory = jest.fn().mockReturnValue({ sendMail });
    const mail = new MailService(configStub(smtpConfig), factory);
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    await expect(
      mail.sendProfessionalWelcome({
        name: 'Maria Exemplo',
        email: 'maria@exemplo.com',
        initialPassword: SENHA,
      }),
    ).resolves.toBe('sent');

    expect(factory).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.exemplo.com',
        port: 587,
        secure: false,
        auth: { user: 'usuario-smtp', pass: 'segredo-smtp' },
      }),
    );
    const message = sendMail.mock.calls[0]![0];
    expect(message.to).toBe('maria@exemplo.com');
    expect(message.from).toContain('nao-responda@exemplo.com');
    expect(message.subject).toMatch(/BioFlovit/);
    expect(message.text).toContain(
      'Olá, Maria Exemplo! Seja bem-vindo ao BioFlovit!',
    );
    expect(message.text).toContain(
      'Seu acesso à plataforma BioFlovit foi criado com sucesso.',
    );
    expect(message.text).toContain('Confira abaixo seus dados de acesso:');
    expect(message.text).toContain('E-mail: maria@exemplo.com');
    expect(message.text).toContain(`Senha provisória: ${SENHA}`);
    expect(message.text).toContain(
      'Acesse a plataforma: https://sistema.exemplo.com',
    );
    expect(message.text).toContain(
      'Importante: Por segurança, recomendamos que altere sua senha provisória no primeiro acesso.',
    );
    expect(message.text).toContain(
      'A partir de agora, você já pode acessar sua conta e utilizar os recursos disponíveis na plataforma.',
    );
    expect(message.text).toContain(
      'Em caso de dúvidas ou dificuldades para entrar, entre em contato com nossa equipe.',
    );
    expect(message.text.trimEnd().endsWith('Equipe BioFlovit')).toBe(true);
    expect(message.html).toContain('Olá, Maria Exemplo!');
    expect(message.html).toContain(`Senha provisória: ${SENHA}`);
    // A senha nunca vai para log.
    const logs = [...logSpy.mock.calls, ...warnSpy.mock.calls]
      .flat()
      .join(' ');
    expect(logs).not.toContain(SENHA);
  });

  it('sem SMTP configurado, não envia e não quebra', async () => {
    const factory = jest.fn();
    const mail = new MailService(
      configStub({ APP_URL: 'https://sistema.exemplo.com' }),
      factory,
    );
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    await expect(
      mail.sendProfessionalWelcome({
        name: 'Maria',
        email: 'maria@exemplo.com',
        initialPassword: SENHA,
      }),
    ).resolves.toBe('not_configured');
    expect(factory).not.toHaveBeenCalled();
  });

  it('falha SMTP retorna failed sem lançar e sem logar a senha', async () => {
    const sendMail = jest.fn().mockRejectedValue(new Error('smtp fora'));
    const mail = new MailService(configStub(smtpConfig), () => ({ sendMail }));
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    await expect(
      mail.sendProfessionalWelcome({
        name: 'Maria',
        email: 'maria@exemplo.com',
        initialPassword: SENHA,
      }),
    ).resolves.toBe('failed');
    expect(warnSpy.mock.calls.flat().join(' ')).not.toContain(SENHA);
  });
});

describe('cadastro de profissional dispara boas-vindas sem derrubar o cadastro', () => {
  const rep = {
    id: 'u-rep',
    name: 'Rep',
    email: 'r@exemplo.com',
    role: 'REPRESENTATIVE' as const,
    representativeId: 'rep-1',
    professionalId: null,
  };
  const dto = {
    name: 'Maria Exemplo',
    email: 'maria@exemplo.com',
    password: SENHA,
    whatsapp: '5511999999999',
    specialty: 'Nutrição',
    professionalType: 'NUTRITIONIST' as const,
    registrationType: 'CRN' as const,
    registrationNumber: '12345',
    registrationState: 'SP',
  };
  const record = {
    id: 'prof-1',
    userId: 'u-prof',
    representativeId: 'rep-1',
    whatsapp: dto.whatsapp,
    specialty: dto.specialty,
    professionalType: dto.professionalType,
    registrationType: dto.registrationType,
    registrationNumber: dto.registrationNumber,
    registrationState: dto.registrationState,
    createdAt: new Date(),
    updatedAt: new Date(),
    coupons: [],
    user: {
      name: dto.name,
      email: dto.email,
      active: true,
    },
    representative: { user: { name: 'Rep' } },
  };

  function prismaStub() {
    return {
      representative: {
        findUnique: jest.fn().mockResolvedValue({ id: 'rep-1' }),
      },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
      professional: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(null) // registro livre
          .mockResolvedValue(record), // findOrFail
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<string>) =>
        cb({
          professional: {
            create: jest
              .fn()
              .mockResolvedValue({ id: 'prof-1', coupons: [] }),
          },
        }),
      ),
    } as unknown as PrismaService;
  }

  it('criação envia boas-vindas e devolve welcomeEmail=sent', async () => {
    const mail = {
      sendProfessionalWelcome: jest.fn().mockResolvedValue('sent'),
    } as unknown as MailService;
    const service = new ProfessionalsService(prismaStub(), mail);
    const result = await service.create(rep, dto);
    expect(result.welcomeEmail).toBe('sent');
    expect(mail.sendProfessionalWelcome).toHaveBeenCalledWith({
      name: dto.name,
      email: dto.email,
      initialPassword: SENHA,
    });
    expect(JSON.stringify(result)).not.toContain(SENHA);
  });

  it('falha de e-mail não desfaz o cadastro', async () => {
    const mail = {
      sendProfessionalWelcome: jest.fn().mockResolvedValue('failed'),
    } as unknown as MailService;
    const service = new ProfessionalsService(prismaStub(), mail);
    await expect(service.create(rep, dto)).resolves.toMatchObject({
      id: 'prof-1',
      welcomeEmail: 'failed',
    });
  });

  it('sem serviço de e-mail, cadastro segue com not_configured', async () => {
    const service = new ProfessionalsService(prismaStub());
    await expect(service.create(rep, dto)).resolves.toMatchObject({
      id: 'prof-1',
      welcomeEmail: 'not_configured',
    });
  });
});
