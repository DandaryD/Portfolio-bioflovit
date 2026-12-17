/**
 * Testes do cliente de API (lib/api.ts) com fetch mockado.
 *
 * Cenários principais: envio do Bearer em memória + cookie HttpOnly
 * (credentials include); em 401, um refresh silencioso e uma única
 * repetição com o token novo; sem laço quando a repetição também dá 401
 * (sessão encerrada e handler avisado); refresh falho não repete a
 * requisição; login (auth:false) não tenta refresh; mensagens de
 * validação da API preservadas; 204 sem corpo aceito; falha de rede vira
 * erro claro. Também fetchAllPages (todas as páginas p/ selects, lista
 * vazia = 1 chamada) e buildQuery (omite vazios, mantém false/0).
 * Nenhum teste chama rede real nem usa credenciais verdadeiras.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  apiRequest,
  buildQuery,
  fetchAllPages,
  getAccessToken,
  setAccessToken,
  setSessionLostHandler,
} from "@/lib/api";

// Fábrica de Response JSON com status, p/ montar as respostas mockadas.
function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Usuário fictício devolvido pelo refresh mockado (dado de teste, não é
// conta real).
const user = {
  id: "u1",
  name: "Admin",
  email: "admin@exemplo.com.br",
  role: "ADMIN",
  representativeId: null,
  professionalId: null,
};

// Substitui o fetch global por uma fila de respostas na ordem e grava
// as chamadas (url/init) p/ assertivas de headers/credentials/método.
// Chamar mais vezes que o previsto falha o teste na hora.
function mockFetchSequence(responses: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error("fetch chamado mais vezes que o esperado");
    return next;
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

// Lê um header do init gravado (headers são objeto simples no cliente).
function header(init: RequestInit, name: string): string | undefined {
  return (init.headers as Record<string, string>)[name];
}

// Isola cada teste: token e handler de sessão zerados antes; globals
// restaurados depois (afterEach), sem vazar estado entre cenários.
beforeEach(() => {
  setAccessToken(null);
  setSessionLostHandler(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("envia Bearer da memória e cookie HttpOnly (credentials: include)", async () => {
    setAccessToken("token-em-memoria");
    const calls = mockFetchSequence([jsonResponse(200, { professionalsCount: 3 })]);

    const data = await apiRequest<{ professionalsCount: number }>("/admin/dashboard");

    expect(data.professionalsCount).toBe(3);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/\/admin\/dashboard$/);
    expect(calls[0].init.credentials).toBe("include");
    expect(header(calls[0].init, "Authorization")).toBe("Bearer token-em-memoria");
  });

  it("em 401 faz um refresh silencioso e repete uma única vez com o token novo", async () => {
    setAccessToken("token-vencido");
    const calls = mockFetchSequence([
      jsonResponse(401, { message: "Unauthorized" }),
      jsonResponse(200, { accessToken: "token-novo", user }),
      jsonResponse(200, { ok: true }),
    ]);

    const data = await apiRequest<{ ok: boolean }>("/orders");

    expect(data.ok).toBe(true);
    expect(calls).toHaveLength(3);
    expect(calls[1].url).toMatch(/\/auth\/refresh$/);
    expect(calls[1].init.method).toBe("POST");
    expect(calls[1].init.credentials).toBe("include");
    expect(header(calls[2].init, "Authorization")).toBe("Bearer token-novo");
    expect(getAccessToken()).toBe("token-novo");
  });

  it("se a repetição também der 401, não entra em laço e encerra a sessão", async () => {
    setAccessToken("token-vencido");
    const onLost = vi.fn();
    setSessionLostHandler(onLost);
    const calls = mockFetchSequence([
      jsonResponse(401, { message: "Unauthorized" }),
      jsonResponse(200, { accessToken: "token-novo", user }),
      jsonResponse(401, { message: "Unauthorized" }),
    ]);

    await expect(apiRequest("/orders")).rejects.toBeInstanceOf(ApiError);
    expect(calls).toHaveLength(3);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
  });

  it("se o refresh falhar, não repete a requisição original", async () => {
    setAccessToken("token-vencido");
    const onLost = vi.fn();
    setSessionLostHandler(onLost);
    const calls = mockFetchSequence([
      jsonResponse(401, { message: "Unauthorized" }),
      jsonResponse(401, { message: "Unauthorized" }),
    ]);

    await expect(apiRequest("/orders")).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(2);
    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it("login (auth: false) não tenta refresh em 401", async () => {
    const calls = mockFetchSequence([
      jsonResponse(401, { message: "E-mail ou senha inválidos." }),
    ]);

    await expect(
      apiRequest("/auth/login", {
        method: "POST",
        body: { email: "a@b.com", password: "errada" },
        auth: false,
      }),
    ).rejects.toMatchObject({
      status: 401,
      messages: ["E-mail ou senha inválidos."],
    });
    expect(calls).toHaveLength(1);
  });

  it("preserva as mensagens de validação da API (array do NestJS)", async () => {
    mockFetchSequence([
      jsonResponse(400, {
        statusCode: 400,
        message: ["registrationState deve ser uma UF", "whatsapp inválido"],
        error: "Bad Request",
      }),
    ]);

    await expect(apiRequest("/professionals", { method: "POST", body: {} })).rejects.toMatchObject(
      {
        status: 400,
        messages: ["registrationState deve ser uma UF", "whatsapp inválido"],
      },
    );
  });

  it("aceita 204 sem corpo (logout, troca de senha)", async () => {
    mockFetchSequence([new Response(null, { status: 204 })]);
    await expect(apiRequest("/auth/logout", { method: "POST" })).resolves.toBeUndefined();
  });

  it("falha de rede vira erro claro, sem vazar detalhes internos", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(apiRequest("/orders")).rejects.toMatchObject({ status: 0 });
  });
});

describe("fetchAllPages", () => {
  it("percorre todas as páginas para o select não perder registros", async () => {
    const calls = mockFetchSequence([
      jsonResponse(200, {
        data: [{ id: "1" }, { id: "2" }],
        meta: { page: 1, pageSize: 2, total: 3, totalPages: 2 },
      }),
      jsonResponse(200, {
        data: [{ id: "3" }],
        meta: { page: 2, pageSize: 2, total: 3, totalPages: 2 },
      }),
    ]);

    const result = await fetchAllPages<{ id: string }>("/professionals", 2);

    expect(result.data.map((item) => item.id)).toEqual(["1", "2", "3"]);
    expect(result.meta.total).toBe(3);
    expect(calls[1].url).toMatch(/page=2&pageSize=2$/);
  });

  it("lista vazia faz uma única requisição", async () => {
    const calls = mockFetchSequence([
      jsonResponse(200, {
        data: [],
        meta: { page: 1, pageSize: 100, total: 0, totalPages: 0 },
      }),
    ]);
    const result = await fetchAllPages("/representatives");
    expect(result.data).toEqual([]);
    expect(calls).toHaveLength(1);
  });
});

describe("buildQuery", () => {
  it("omite undefined, null e string vazia, mantendo false e 0", () => {
    expect(
      buildQuery({
        page: 1,
        search: "",
        active: false,
        professionalId: undefined,
        status: null,
        paidOnly: true,
      }),
    ).toBe("?page=1&active=false&paidOnly=true");
    expect(buildQuery({})).toBe("");
  });
});
