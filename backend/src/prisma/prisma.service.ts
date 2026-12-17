/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/prisma/prisma.service.ts
 * ------------------------------------------------------------
 * Cliente Prisma único da aplicação (conexão com o MySQL).
 *
 * Papel no sistema: estende o PrismaClient gerado a partir do schema e o
 * expõe como provider injetável. Todos os services recebem esta instância
 * por injeção de dependência e usam suas transações ($transaction) quando
 * uma operação de negócio precisa ser atômica (ex.: criar profissional
 * cupom + atribuir pedidos pendentes, ou rotacionar o refresh token).
 *
 * Ciclo de vida: conecta sob demanda (sem $connect ansioso) e desconecta no
 * encerramento do módulo, via hooks de shutdown habilitados no bootstrap.
 * ============================================================
 */

import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Cliente Prisma único da aplicação.
 *
 * Sem $connect() ansioso na inicialização: o Prisma conecta sob demanda, o
 * que mantém GET /health como liveness de verdade (responde mesmo com o
 * banco fora) e não gasta conexão da quota da Hostinger à toa. O tamanho do
 * pool vem de connection_limit na DATABASE_URL.
 */
/**
 * Provider singleton do Nest. Herdar de PrismaClient mantém a API completa
 * do Prisma (modelos, transações, agregações) sem camada intermediária
 * desnecessária; o tamanho do pool vem do parâmetro connection_limit da
 * URL do banco, ajustável por ambiente sem tocar em código.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  /**
   * Fecha as conexões ao desligar o processo (deploy, reinício), para não
   * deixar conexões penduradas ocupando a quota do banco.
   */
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
