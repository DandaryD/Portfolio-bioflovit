/**
 * Configuração do Vitest (testes unitários do frontend).
 *
 * Papel no sistema: roda os testes de lib/ (cliente de API/refresh,
// roteamento por papel, formatação, schemas Zod e WhatsApp) em ambiente
 * Node puro — são funções lógicas, sem DOM. O alias "@" espelha o
 * tsconfig para os testes importarem como o código de produção.
 */

import { defineConfig } from "vitest/config";
import path from "node:path";

// alias @ -> ./src; environment node (sem jsdom: nada aqui renderiza);
// include restrito a src/**/*.test.ts (testes .tsx de componente não
// fazem parte desta suíte).
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
