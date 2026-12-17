/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/main.ts
 * ------------------------------------------------------------
 * Ponto de entrada (bootstrap) da API NestJS do BioFlovit.
 *
 * Papel no sistema: cria a aplicação Express/Nest, fixa o prefixo global
 * /api/v1 e configura, nesta ordem, os parsers de corpo, cookies, CORS,
 * cabeçalhos de segurança (helmet) e o ValidationPipe global que valida
 * todos os DTOs de entrada. É aqui que se decide que a rota do webhook da
 * Yampi recebe o corpo BRUTO (bytes), enquanto as demais rotas recebem JSON
 * já interpretado — distinção essencial para conferir a assinatura HMAC.
 *
 * Entradas: variáveis de ambiente já validadas (ver config/env.ts).
 * Saída: processo HTTP escutando na porta configurada; nenhuma regra de
 * negócio mora neste arquivo.
 * ============================================================
 */

import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { json, raw } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import type { AppEnv } from './config/env';

/**
 * Caminho completo da rota do webhook (prefixo global + rota do controller).
 * Precisa ser conhecido antes do registro dos parsers, porque só esta rota
 * usa parser raw; qualquer outra rota com corpo bruto quebraria os DTOs.
 */
const WEBHOOK_PATH = '/api/v1/webhooks/yampi';

/**
 * Sobe a API. Por que bodyParser desligado no Nest: quem escolhe o parser de
 * cada rota é este bootstrap. O webhook precisa dos bytes exatos recebidos
 * para validar o HMAC-SHA256 da Yampi (re-serializar o JSON mudaria espaços
 * e ordem de chaves e a assinatura não bateria); o restante da API usa JSON
 * com limite de tamanho próprio, menor que o do webhook.
 *
 * CORS é allowlist fechada com credentials: true, porque o refresh token
 * viaja em cookie HttpOnly — origem fora da lista não lê nem envia sessão.
 * O ValidationPipe com whitelist + forbidNonWhitelisted rejeita campo
 * desconhecido no corpo (proteção contra mass assignment, ex.: tentar
 * enviar role ou active onde o DTO não prevê) e transforma a entrada nos
 * tipos dos DTOs, sem conversão implícita silenciosa.
 */
async function bootstrap(): Promise<void> {
  // bodyParser desligado: quem decide o parser de cada rota é este arquivo.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  const config = app.get(ConfigService<AppEnv, true>);
  const logger = new Logger('Bootstrap');

  app.setGlobalPrefix('api/v1');
  app.disable('x-powered-by');
  if (config.get('TRUST_PROXY', { infer: true })) {
    app.set('trust proxy', 1);
  }

  app.use(helmet());

  // Corpo BRUTO somente no webhook, antes do parser JSON: a assinatura HMAC
  // é sobre os bytes recebidos, e o JSON só é lido depois de validá-la.
  app.use(
    WEBHOOK_PATH,
    raw({
      type: '*/*',
      limit: config.get('WEBHOOK_BODY_LIMIT_BYTES', { infer: true }),
    }),
  );
  app.use(
    json({ limit: config.get('BODY_LIMIT_BYTES', { infer: true }) }),
  );
  app.use(cookieParser());

  const origins = config.get('CORS_ORIGINS', { infer: true });
  app.enableCors({
    origin: (origin, callback) => {
      // Sem Origin (curl, webhook) não é navegador; com Origin, só a lista.
      if (!origin || origins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origem não autorizada pelo CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      // Campo desconhecido é erro, não silêncio: protege contra mass
      // assignment (mandar role/active onde não cabe) e contra typo de cliente.
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  app.enableShutdownHooks();
  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  logger.log(`BioFlovit API em http://localhost:${port}/api/v1`);
}

void bootstrap();
