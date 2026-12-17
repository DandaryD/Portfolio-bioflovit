/**
 * Testes do roteamento por papel (lib/auth-routing.ts), funções puras.
 *
 * Cenários: cada papel cai no seu painel (/admin, /representante,
 * /profissional); durante a restauração da sessão a decisão é aguardar
 * (nunca mostrar o painel); sem sessão vai p/ /login; papel na própria
 * área é permitido; papel errado é redirecionado ao painel dele — nunca
 * permitido na área alheia.
 */

import { describe, expect, it } from "vitest";
import { decideAccess, homeForRole } from "@/lib/auth-routing";

describe("homeForRole", () => {
  it("leva cada papel ao seu painel", () => {
    expect(homeForRole("ADMIN")).toBe("/admin");
    expect(homeForRole("REPRESENTATIVE")).toBe("/representante");
    expect(homeForRole("PROFESSIONAL")).toBe("/profissional");
  });
});

describe("decideAccess", () => {
  it("aguarda a restauração da sessão sem mostrar o painel", () => {
    expect(decideAccess("loading", null, "ADMIN")).toEqual({ kind: "loading" });
  });

  it("manda quem não tem sessão para o login", () => {
    expect(decideAccess("unauthenticated", null, "PROFESSIONAL")).toEqual({
      kind: "redirect",
      to: "/login",
    });
  });

  it("permite o papel na própria área", () => {
    expect(decideAccess("authenticated", "REPRESENTATIVE", "REPRESENTATIVE")).toEqual({
      kind: "allow",
    });
  });

  it("redireciona papel errado para o painel dele, nunca permite", () => {
    expect(decideAccess("authenticated", "PROFESSIONAL", "ADMIN")).toEqual({
      kind: "redirect",
      to: "/profissional",
    });
    expect(decideAccess("authenticated", "REPRESENTATIVE", "ADMIN")).toEqual({
      kind: "redirect",
      to: "/representante",
    });
    expect(decideAccess("authenticated", "ADMIN", "PROFESSIONAL")).toEqual({
      kind: "redirect",
      to: "/admin",
    });
  });
});
