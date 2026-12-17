/**
 * Testes de formatação (lib/format.ts): dinheiro sem ponto flutuante.
 *
 * Cenários: strings decimais da API viram BRL pt-BR (milhar, vírgula,
 * negativo); valores grandes demais p/ Number mantêm precisão via BigInt;
 * casas extras arredondam meio-para-cima; entrada inválida/ausente vira
 * "—" (nunca inventa valor); total de item = unitário x quantidade sem
 * float; datas formatam em pt-BR e inválidas viram "—".
 */

import { describe, expect, it } from "vitest";
import {
  decimalToCents,
  formatBRL,
  formatDate,
  formatLineTotal,
} from "@/lib/format";

describe("formatBRL", () => {
  it("formata strings decimais da API em BRL", () => {
    expect(formatBRL("0")).toBe("R$ 0,00");
    expect(formatBRL("0.10")).toBe("R$ 0,10");
    expect(formatBRL("1234.5")).toBe("R$ 1.234,50");
    expect(formatBRL("1234567.89")).toBe("R$ 1.234.567,89");
    expect(formatBRL("-99.90")).toBe("-R$ 99,90");
  });

  it("não perde precisão onde Number perderia", () => {
    // 9999999999.99 não é representável exatamente em ponto flutuante.
    expect(formatBRL("9999999999.99")).toBe("R$ 9.999.999.999,99");
    expect(formatBRL("123456789012345.67")).toBe("R$ 123.456.789.012.345,67");
    expect(decimalToCents("0.29")).toBe(29n);
  });

  it("arredonda casas extras meio-para-cima", () => {
    expect(formatBRL("1.004")).toBe("R$ 1,00");
    expect(formatBRL("1.005")).toBe("R$ 1,01");
    expect(formatBRL("9.999")).toBe("R$ 10,00");
  });

  it("não inventa valor para entrada inválida", () => {
    expect(formatBRL(null)).toBe("—");
    expect(formatBRL(undefined)).toBe("—");
    expect(formatBRL("")).toBe("—");
    expect(formatBRL("1.234,56")).toBe("—");
    expect(formatBRL("abc")).toBe("—");
  });
});

describe("formatLineTotal", () => {
  it("multiplica preço unitário por quantidade sem ponto flutuante", () => {
    expect(formatLineTotal("19.90", 3)).toBe("R$ 59,70");
    expect(formatLineTotal("0.10", 7)).toBe("R$ 0,70");
    expect(formatLineTotal("10.00", 0)).toBe("R$ 0,00");
    expect(formatLineTotal("x", 2)).toBe("—");
  });
});

describe("formatDate", () => {
  it("retorna traço para ausência ou data inválida", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("não é data")).toBe("—");
  });

  it("formata em pt-BR", () => {
    expect(formatDate("2026-12-12T12:00:00.000Z")).toMatch(/^\d{2}\/\d{2}\/2026$/);
  });
});
