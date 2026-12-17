/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/common/http-exception.filter.ts
 * ------------------------------------------------------------
 * Filtro global de exceções: um único formato de erro para toda a API.
 *
 * Papel no sistema: traduz qualquer exceção lançada num handler/service
 * para a resposta JSON { statusCode, message, error }. Erros de negócio
 * (HttpException) preservam status e mensagem; conflitos de unicidade do
 * banco que escapam das pré-checagens (corrida entre requisições) viram 409
 * com mensagem amigável por constraint; registro inexistente vira 404;
 * JSON malformado vira 400 e corpo acima do limite vira 413.
 *
 * Segurança: erro inesperado vira 500 genérico. Stack, SQL e detalhe de
 * banco ficam só no log do servidor, nunca na resposta ao cliente.
 * ============================================================
 */

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

/**
 * Um formato de erro só: { statusCode, message, error }.
 *
 * Erros inesperados viram 500 genérico — detalhe de banco, SQL e stack ficam
 * no log do servidor, nunca na resposta. Conflitos de unicidade que escaparem
 * da pré-checagem dos services (corrida entre duas requisições) viram 409 com
 * mensagem útil, em vez de 500.
 */
/**
 * Mensagens por constraint única do schema. A chave é o nome da constraint
 * que o Prisma devolve no erro P2002; constraint sem mensagem mapeada cai no
 * texto genérico de conflito. Cobre e-mail, registro profissional (conselho
 * número + UF), código e promocode_id do cupom e id do pedido Yampi.
 */
const UNIQUE_MESSAGES: Record<string, string> = {
  uq_users_email: 'Já existe um usuário com este e-mail',
  uq_professionals_registration:
    'Já existe um profissional com este registro (conselho, número e UF)',
  uq_coupons_code: 'Já existe um cupom registrado com este código',
  uq_coupons_yampi_promocode_id:
    'Já existe um cupom registrado com este ID da Yampi',
  uq_orders_yampi_order_id: 'Este pedido da Yampi já está registrado',
};

/**
 * Filtro catch-all registrado como APP_FILTER no módulo raiz. A ordem das
 * conferências importa: primeiro HttpException (erro esperado, com status
 * próprio), depois erros conhecidos do Prisma, depois erros de parsing do
 * corpo, e por fim o 500 genérico com log completo no servidor.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  /**
   * Entrada: exceção qualquer + contexto HTTP. Saída: resposta JSON já
   * enviada com status e mensagem saneados. Não relança: é a última linha
   * antes do cliente, inclusive para erros de programação.
   */
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Erro interno do servidor';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        error = exception.name;
      } else {
        const record = body as Record<string, unknown>;
        const rawMessage = record['message'];
        message =
          typeof rawMessage === 'string' || Array.isArray(rawMessage)
            ? (rawMessage as string | string[])
            : exception.message;
        error =
          typeof record['error'] === 'string' ? record['error'] : exception.name;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        error = 'Conflict';
        const target = exception.meta?.['target'];
        const key = typeof target === 'string' ? target : '';
        message =
          UNIQUE_MESSAGES[key] ?? 'Já existe um registro com estes dados';
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        error = 'Not Found';
        message = 'Registro não encontrado';
      } else if (exception.code === 'P2003') {
        status = HttpStatus.CONFLICT;
        error = 'Conflict';
        message = 'A operação viola um vínculo existente entre registros';
      } else {
        this.logger.error(
          `Erro Prisma ${exception.code} em ${request.method} ${request.url}`,
          exception.stack,
        );
      }
    } else if (
      exception instanceof SyntaxError &&
      'body' in exception
    ) {
      // JSON malformado no corpo da requisição.
      status = HttpStatus.BAD_REQUEST;
      error = 'Bad Request';
      message = 'Corpo da requisição não é um JSON válido';
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      (exception as { type?: unknown }).type === 'entity.too.large'
    ) {
      status = HttpStatus.PAYLOAD_TOO_LARGE;
      error = 'Payload Too Large';
      message = 'Corpo da requisição acima do limite permitido';
    } else {
      this.logger.error(
        `Erro inesperado em ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json({ statusCode: status, message, error });
  }
}
