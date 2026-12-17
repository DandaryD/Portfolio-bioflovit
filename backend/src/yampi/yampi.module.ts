/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/yampi/yampi.module.ts
 * ------------------------------------------------------------
 * Módulo da integração com a Yampi.
 *
 * Papel no sistema: registra o controller e os dois services — o cliente de
 * consulta de cupom (saída para a API da Yampi) e o receptor de webhook
 * (entrada das vendas). Parser, HMAC e datas são funções puras importadas
 * direto, sem provider, o que os mantém testáveis isoladamente.
 * ============================================================
 */

import { Module } from '@nestjs/common';
import { YampiClientService } from './yampi-client.service';
import { YampiController } from './yampi.controller';
import { YampiWebhookService } from './yampi-webhook.service';

/** Registro do módulo: rotas + cliente de cupom + receptor de webhook. */
@Module({
  controllers: [YampiController],
  providers: [YampiClientService, YampiWebhookService],
})
export class YampiModule {}
