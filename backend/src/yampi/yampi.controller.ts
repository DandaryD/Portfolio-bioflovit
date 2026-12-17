/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/yampi/yampi.controller.ts
 * ------------------------------------------------------------
 * Rotas HTTP da integração com a Yampi: resolver cupom e receber webhook.
 *
 * Papel no sistema: duas portas bem diferentes. POST /yampi/coupons/resolve
 * é rota interna autenticada (ADMIN/REPRESENTATIVE) que descobre o
 * promocode_id de um cupom já criado manualmente na Yampi, para registrar
 * no BioFlovit sem digitar ID na mão. POST /webhooks/yampi é pública porque
 * quem chama é a Yampi; a autenticação dela é a assinatura HMAC sobre os
 * bytes brutos, conferida no service antes de qualquer leitura do JSON.
 *
 * O checkout e o pagamento continuam na Yampi: aqui só entra o fato da
 * venda, para atribuir ao profissional/representante dono do cupom.
 * ============================================================
 */

import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public, Roles } from '../auth/decorators';
import { ResolveCouponDto } from './dto/yampi.dto';
import { YampiClientService } from './yampi-client.service';
import { YampiWebhookService } from './yampi-webhook.service';

/**
 * Sem prefixo porque as rotas vivem em espaços distintos (/yampi/... e
 * /webhooks/...). Controller fino: cliente da API e regra do webhook ficam
 * nos services; aqui só RBAC, rate limit e a exigência de corpo bruto.
 */
@Controller()
export class YampiController {
  constructor(
    private readonly client: YampiClientService,
    private readonly webhook: YampiWebhookService,
  ) {}

  /** Descobre o id de um cupom já criado à mão na Yampi. Não cria cupom. */
  /**
   * POST /yampi/coupons/resolve (ADMIN/REPRESENTATIVE, 30/min por IP) —
   * entrada: { code } normalizado. Saída: código, promocode_id como string e
   * se o cupom está ativo na Yampi. Não cria nem altera cupom lá; sem
   * credenciais configuradas responde 503 orientando informar o ID manual.
   */
  @Roles('ADMIN', 'REPRESENTATIVE')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('yampi/coupons/resolve')
  @HttpCode(HttpStatus.OK)
  resolveCoupon(@Body() dto: ResolveCouponDto) {
    return this.client.resolveCoupon(dto.code);
  }

  /**
   * Público porque quem chama é a Yampi; a autenticação é a assinatura
   * HMAC sobre os bytes brutos. Sem rate limit por IP: os envios legítimos
   * vêm de poucos IPs da Yampi e um pico de pedidos não pode virar 429 —
   * a proteção aqui é assinatura, limite de corpo e idempotência.
   */
  /**
   * POST /webhooks/yampi (pública, sem rate limit por IP) — entrada: corpo
   * bruto (Buffer, garantido pelo parser raw do bootstrap) e o cabeçalho de
   * assinatura. Corpo vazio ou não-bruto responde 400 antes do service;
   * assinatura inválida responde 401 sem gravar nada; sucesso responde
   * { received: true, duplicate } indicando se era reenvio idempotente.
   */
  @Public()
  @SkipThrottle()
  @Post('webhooks/yampi')
  @HttpCode(HttpStatus.OK)
  receiveWebhook(
    @Req() request: Request,
    @Headers('x-yampi-hmac-sha256') signature: string | undefined,
  ) {
    const rawBody: unknown = request.body;
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
      throw new BadRequestException('Corpo do webhook vazio');
    }
    return this.webhook.handle(rawBody, signature);
  }
}
