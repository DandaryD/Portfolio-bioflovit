/**
 * Testes do link de WhatsApp do admin (lib/whatsapp.ts).
 *
 * Cenários: número só com DDD ganha o 55; número já com código do país é
 * mantido; ausente/curto/longo demais retorna null (botão desabilitado);
 * link wa.me sai com a mensagem codificada p/ URL; sem número válido o
 * link é null; a mensagem pronta cita o tipo da solicitação (amostra ou
 * bolsa) sem dados sensíveis.
 */

import { describe, expect, it } from "vitest";
import {
  normalizeWhatsappNumber,
  requestWhatsappMessage,
  whatsappLink,
} from "./whatsapp";

describe("normalizeWhatsappNumber", () => {
  it("adiciona 55 quando só há DDD + número", () => {
    expect(normalizeWhatsappNumber("(11) 98765-4321")).toBe("5511987654321");
    expect(normalizeWhatsappNumber("1134567890")).toBe("551134567890");
  });

  it("mantém número que já tem código do país", () => {
    expect(normalizeWhatsappNumber("+55 11 98765-4321")).toBe("5511987654321");
  });

  it("retorna null para ausente ou inválido", () => {
    expect(normalizeWhatsappNumber(null)).toBeNull();
    expect(normalizeWhatsappNumber("")).toBeNull();
    expect(normalizeWhatsappNumber("123")).toBeNull();
    expect(normalizeWhatsappNumber("551198765432100")).toBeNull();
  });
});

describe("whatsappLink", () => {
  it("monta wa.me com mensagem codificada", () => {
    const link = whatsappLink("(11) 98765-4321", "Olá! Tudo bem?");
    expect(link).toBe(
      `https://wa.me/5511987654321?text=${encodeURIComponent("Olá! Tudo bem?")}`,
    );
  });

  it("retorna null sem número válido", () => {
    expect(whatsappLink(null, "oi")).toBeNull();
    expect(whatsappLink("abc", "oi")).toBeNull();
  });
});

describe("requestWhatsappMessage", () => {
  it("cita o tipo da solicitação sem dados sensíveis", () => {
    expect(requestWhatsappMessage("Maria Silva", "SAMPLE")).toContain(
      "solicitação de amostra",
    );
    expect(requestWhatsappMessage("Maria Silva", "CONGRESS")).toContain(
      "bolsa para congresso/evento",
    );
    expect(requestWhatsappMessage("Maria Silva", "SAMPLE")).toContain("Maria");
  });
});
