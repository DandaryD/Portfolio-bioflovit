/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/prisma/prisma.module.ts
 * ------------------------------------------------------------
 * Módulo global de acesso ao banco via Prisma.
 *
 * Papel no sistema: disponibiliza uma única instância de PrismaService para
 * todos os módulos de domínio, sem cada um precisar importar este módulo
 * (@Global). É a fronteira única com o MySQL: services falam com o Prisma,
 * nunca com SQL solto espalhado pela aplicação.
 * ============================================================
 */

import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Global porque praticamente todo service usa o banco; exportar o
 * PrismaService aqui evita imports repetidos e garante instância única
 * (um só pool de conexões para o processo inteiro).
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
