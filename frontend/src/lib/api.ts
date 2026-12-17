/**
 * Cliente HTTP único do frontend do BioFlovit (cópia de portfólio).
 *
 * Papel no sistema: toda chamada à API REST passa por aqui — painéis e
 * hooks de queries nunca chamam `fetch` diretamente. Este módulo concentra
 * a política de sessão do navegador:
 *  - access token JWT de vida curta guardado SOMENTE em memória (variável
 *    de módulo); nunca em localStorage/sessionStorage/cookie legível por JS,
 *    para reduzir o impacto de um XSS;
 *  - refresh token opaco em cookie HttpOnly emitido pelo backend, enviado
 *    automaticamente com `credentials: "include"`;
 *  - em HTTP 401, um único refresh silencioso (compartilhado entre
 *    requisições concorrentes) e uma única repetição da requisição.
 * Também normaliza erros da API em `ApiError` com mensagens exibíveis.
 */

import type { AuthResponse, Paginated } from "@/types/api";

/**
 * Cliente único da API do BioFlovit.
 *
 * Regras do contrato (docs/ARQUITETURA.md, seção 5):
 * - access token JWT curto mantido SOMENTE em memória (nunca em
 *   localStorage/sessionStorage/cookie acessível a JS);
 * - refresh token em cookie HttpOnly do backend, enviado com
 *   `credentials: "include"`;
 * - em 401, um único refresh silencioso (compartilhado entre requisições
 *   concorrentes) e uma única repetição da requisição original.
 */

// Base da API (ex.: https://api.exemplo.com/api/v1 em produção). Vem de
// NEXT_PUBLIC_API_URL; o padrão local aponta para o backend de dev.
// Barras finais são removidas para os caminhos poderem começar com "/".
export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1"
).replace(/\/+$/, "");

/**
 * Erro de API já traduzido para a tela: `status` é o HTTP (0 = falha de
 * rede) e `messages` são textos prontos para exibir ao usuário.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly messages: string[];

  constructor(status: number, messages: string[]) {
    super(messages.join(" "));
    this.name = "ApiError";
    this.status = status;
    this.messages = messages;
  }
}

// Estado de sessão em memória (não persiste entre recarregamentos: a
// sessão é restaurada pelo cookie HttpOnly via refreshSession).
// `refreshInFlight` deduplica refreshes concorrentes; `onSessionLost` é o
// callback registrado pelo AuthProvider para derrubar a UI p/ o login.
let accessToken: string | null = null;
let refreshInFlight: Promise<AuthResponse | null> | null = null;
let onSessionLost: (() => void) | null = null;

// Define/limpa o access token em memória. Chamado pelo AuthProvider
// (login/logout) e internamente após refresh bem-sucedido ou perdido.
export function setAccessToken(token: string | null): void {
  accessToken = token;
}

// Lê o token atual (usado sobretudo em testes; a UI não deve precisar).
export function getAccessToken(): string | null {
  return accessToken;
}

/** O provedor de autenticação registra aqui o que fazer se a sessão cair. */
export function setSessionLostHandler(handler: (() => void) | null): void {
  onSessionLost = handler;
}

/**
 * Extrai mensagens legíveis do corpo de erro do backend (NestJS pode
 * devolver `message` como string ou array de validações, ou `error`).
 * Sem corpo aproveitável, cai para mensagens padrão por status HTTP,
 * para a tela nunca mostrar um erro cru ou vazio.
 */
function extractMessages(status: number, body: unknown): string[] {
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    const message = record.message;
    if (Array.isArray(message)) {
      const messages = message.filter(
        (m): m is string => typeof m === "string" && m.length > 0,
      );
      if (messages.length > 0) return messages;
    }
    if (typeof message === "string" && message.length > 0) return [message];
    if (typeof record.error === "string" && record.error.length > 0) {
      return [record.error];
    }
  }
  if (status === 401) return ["Sessão expirada. Entre novamente."];
  if (status === 403) return ["Você não tem permissão para esta ação."];
  if (status === 404) return ["Registro não encontrado."];
  if (status === 409) return ["Já existe um registro com esses dados."];
  if (status === 429) return ["Muitas tentativas. Aguarde e tente de novo."];
  if (status >= 500) return ["Erro interno do servidor. Tente novamente."];
  return [`A requisição falhou (HTTP ${status}).`];
}

// Lê o corpo como JSON tolerando 204/sem corpo/corpo não-JSON
// (retorna undefined nesses casos, sem lançar).
async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Fetch de baixo nível: monta headers (Accept JSON; Content-Type só com
 * corpo; Authorization Bearer quando há token e `withAuth`), sempre com
 * cookies (`credentials: "include"`, p/ o refresh HttpOnly) e corpo JSON.
 * Falha de rede vira ApiError status 0 com mensagem clara, sem vazar
 * detalhes internos do navegador.
 */
async function rawFetch(
  path: string,
  method: string,
  body: unknown,
  withAuth: boolean,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (withAuth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`${API_URL}${path}`, {
      method,
      headers,
      credentials: "include",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, [
      "Não foi possível conectar à API do BioFlovit. Verifique se o backend está no ar e tente novamente.",
    ]);
  }
}

/**
 * Refresh silencioso via cookie HttpOnly. Chamadas concorrentes compartilham
 * a mesma promessa, para não disparar vários refreshes (o token é rotativo).
 * Retorna null quando não há sessão válida — isso não é um erro de tela.
 */
export function refreshSession(): Promise<AuthResponse | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const response = await rawFetch("/auth/refresh", "POST", undefined, false);
      if (!response.ok) {
        accessToken = null;
        return null;
      }
      const data = (await parseBody(response)) as AuthResponse;
      accessToken = data.accessToken;
      return data;
    } catch {
      accessToken = null;
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

// Opções de apiRequest: método (padrão GET), corpo JSON opcional e
// `auth: false` apenas para o login (sem token e sem tentar refresh).
export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** false apenas para login (ainda não há token nem refresh a tentar). */
  auth?: boolean;
}

/**
 * Ponto de entrada das chamadas autenticadas.
 * Entrada: caminho relativo à API_URL + opções. Saída: corpo JSON já
 * tipado como T. Em 401 (com auth), tenta UM refresh silencioso e repete
 * a requisição UMA vez com o token novo; se continuar 401, limpa o token
 * e avisa o handler de sessão perdida (UI volta ao login) antes de lançar
 * ApiError. Respostas de erro viram ApiError com mensagens da API.
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const withAuth = options.auth ?? true;

  let response = await rawFetch(path, method, options.body, withAuth);

  if (response.status === 401 && withAuth) {
    const refreshed = await refreshSession();
    if (refreshed) {
      // Uma única repetição, já com o novo access token.
      response = await rawFetch(path, method, options.body, withAuth);
    }
    if (response.status === 401) {
      accessToken = null;
      onSessionLost?.();
    }
  }

  const body = await parseBody(response);
  if (!response.ok) {
    throw new ApiError(response.status, extractMessages(response.status, body));
  }
  return body as T;
}

/** Monta "?a=1&b=2" ignorando undefined/null/string vazia. */
// (Ver comentário acima da função.) Monta a query string ignorando
// undefined/null/"" — assim filtros vazios não poluem a URL — mas mantém
// false e 0, que são filtros válidos (ex.: active=false).
export function buildQuery(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

/**
 * Todas as páginas de uma lista, para campos de seleção. Sem isto, o
 * profissional/representante de número 101 simplesmente não apareceria
 * no select. Listas operacionais continuam paginadas na tela.
 */
// (Ver comentário acima.) Percorre page=1..totalPages sequencialmente e
// devolve um Paginated sintético com todos os itens (meta de página
// única). Usado só para selects; listas da tela seguem paginadas.
export async function fetchAllPages<T>(
  path: string,
  pageSize = 100,
): Promise<Paginated<T>> {
  const first = await apiRequest<Paginated<T>>(
    `${path}${buildQuery({ page: 1, pageSize })}`,
  );
  const data = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page += 1) {
    const next = await apiRequest<Paginated<T>>(
      `${path}${buildQuery({ page, pageSize })}`,
    );
    data.push(...next.data);
  }
  return {
    data,
    meta: { page: 1, pageSize: data.length, total: first.meta.total, totalPages: 1 },
  };
}

/** Mensagem legível de qualquer erro capturado, para exibir na tela. */
// (Ver comentário acima.) ApiError expõe suas mensagens; Error comum
// expõe a própria; qualquer outra coisa vira mensagem genérica.
export function errorMessages(error: unknown): string[] {
  if (error instanceof ApiError) return error.messages;
  if (error instanceof Error && error.message) return [error.message];
  return ["Ocorreu um erro inesperado. Tente novamente."];
}
