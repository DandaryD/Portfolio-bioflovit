/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/yampi/yampi-client.service.ts
 * ------------------------------------------------------------
 * Cliente de consulta de cupom na API da Yampi (somente leitura).
 *
 * Papel no sistema: dado o código de um cupom criado manualmente no painel
 * da Yampi, descobre o promocode_id dele para o registro no BioFlovit — é o
 * promocode_id, não o código, que o webhook de pedido traz para atribuir a
 * venda. Não cria, edita nem apaga cupom na Yampi.
 *
 * Credenciais (alias da loja, token e chave) vivem só no ambiente do
 * servidor: nunca vão ao navegador, ao log ou à mensagem de erro. Sem
 * credenciais, a rota responde 503 e o ID pode ser informado manualmente.
 * ============================================================
 */

import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeCouponCode } from '../common/normalization';
import type { AppEnv } from '../config/env';

/**
 * Resposta da consulta: código normalizado, promocode_id como string (sem
 * perda de precisão) e se o cupom está ativo na Yampi no momento da busca.
 */
export interface ResolvedCoupon {
  code: string;
  yampiPromocodeId: string;
  active: boolean;
}

/**
 * Consulta de cupom na API da Yampi, e só isso.
 *
 * GET {base}/{alias}/pricing/promocodes?code=... com os headers User-Token e
 * User-Secret-Key (https://docs.yampi.com.br/api-reference/promocoes/cupons/listar-cupons.md).
 * Serve para descobrir o id de um cupom criado manualmente no painel: o
 * BioFlovit não cria, edita nem apaga cupom na Yampi neste MVP. Credenciais
 * ficam no servidor e nunca vão para o navegador, para o log ou para o erro.
 */
/**
 * Service de saída HTTP para a Yampi. Uma operação só (resolveCoupon), com
 * timeout curto e tradução de cada falha para o erro HTTP adequado, sempre
 * com saída manual alternativa na mensagem quando fizer sentido.
 */
@Injectable()
export class YampiClientService {
  private readonly logger = new Logger(YampiClientService.name);

  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  /**
   * Resolve código em promocode_id: normaliza o código, exige as três
   * credenciais configuradas (503 se faltarem), consulta a lista de cupons
   * filtrada pelo código com os cabeçalhos de autenticação da Yampi e
   * procura a correspondência exata já normalizada na resposta.
   * Erros: 404 se o cupom não existe lá (criar no painel primeiro), 502 para
   * rede, credencial recusada, resposta inesperada ou ID inutilizável. O ID
   * aceito é inteiro positivo seguro ou string de dígitos; sai como string.
   */
  async resolveCoupon(rawCode: string): Promise<ResolvedCoupon> {
    const code = normalizeCouponCode(rawCode);
    const alias = this.config.get('YAMPI_ALIAS', { infer: true });
    const token = this.config.get('YAMPI_USER_TOKEN', { infer: true });
    const secretKey = this.config.get('YAMPI_USER_SECRET_KEY', { infer: true });
    if (!alias || !token || !secretKey) {
      throw new ServiceUnavailableException(
        'Credenciais da API Yampi não configuradas neste servidor. ' +
          'Informe o ID do cupom manualmente.',
      );
    }
    const base = this.config.get('YAMPI_API_BASE_URL', { infer: true });
    const url = new URL(
      `${base}/${encodeURIComponent(alias)}/pricing/promocodes`,
    );
    url.searchParams.set('code', code);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Token': token,
          'User-Secret-Key': secretKey,
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      this.logger.warn('Falha de rede ao consultar cupom na Yampi');
      throw new BadGatewayException(
        'Não foi possível falar com a Yampi agora. Tente de novo ou informe o ID manualmente.',
      );
    }

    if (response.status === 404) {
      throw new NotFoundException(
        `Cupom ${code} não encontrado na Yampi. Crie o cupom no painel da Yampi primeiro.`,
      );
    }
    if (!response.ok) {
      // Só o status vai ao log: o corpo da Yampi pode ecoar dados da conta.
      this.logger.warn(`Yampi respondeu ${response.status} ao consultar cupom`);
      throw new BadGatewayException(
        response.status === 401 || response.status === 403
          ? 'A Yampi recusou as credenciais configuradas neste servidor.'
          : 'A Yampi não respondeu como esperado. Tente de novo ou informe o ID manualmente.',
      );
    }

    let body: unknown;
    try {
      body = (await response.json()) as unknown;
    } catch {
      throw new BadGatewayException('A Yampi devolveu uma resposta ilegível.');
    }
    const data =
      typeof body === 'object' && body !== null
        ? (body as Record<string, unknown>)['data']
        : undefined;
    const list = Array.isArray(data) ? data : [];
    const match = list.find(
      (entry): entry is Record<string, unknown> =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as Record<string, unknown>)['code'] === 'string' &&
        normalizeCouponCode(
          (entry as Record<string, unknown>)['code'] as string,
        ) === code,
    );
    if (!match) {
      throw new NotFoundException(
        `Cupom ${code} não encontrado na Yampi. Crie o cupom no painel da Yampi primeiro.`,
      );
    }
    const id = match['id'];
    if (
      (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) &&
      (typeof id !== 'string' || !/^[1-9]\d*$/.test(id))
    ) {
      throw new BadGatewayException(
        'A Yampi devolveu o cupom sem um ID utilizável.',
      );
    }
    return {
      code,
      yampiPromocodeId: String(id),
      active: match['active'] === true,
    };
  }
}
