/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/config/env.ts
 * ------------------------------------------------------------
 * Contrato e validação das variáveis de ambiente da API.
 *
 * Papel no sistema: define o tipo AppEnv (tudo que o restante do código pode
 * ler via ConfigService, já tipado e com padrões aplicados) e a função
 * validateEnv, executada na inicialização. Se algo estiver inválido, o
 * processo não sobe e o erro lista todos os problemas de uma vez.
 *
 * Regras protegidas aqui: segredo JWT com tamanho mínimo, CORS sem curinga
 * (a API usa cookie de refresh), cookie seguro obrigatório em produção e
 * com SameSite=none, credenciais da Yampi todas juntas ou nenhuma (meia
 * configuração viraria erro confuso em tempo de requisição) e limites de
 * tamanho de corpo e de validade dos tokens dentro de faixas sãs.
 * Nenhum valor real de segredo existe neste arquivo: só nomes e regras.
 * ============================================================
 */

/**
 * Ambiente validado na inicialização. A API recusa subir com configuração
 * inválida, em vez de falhar depois, no meio de uma requisição.
 *
 * Segredos só existem aqui, vindos de variáveis de ambiente. Nenhum valor
 * real fica no código ou no .env.example.
 */
/**
 * Ambiente já validado e tipado. Campos de segredo (URL do banco, segredo
 * JWT, segredo do webhook e credenciais da API Yampi) vêm só do ambiente do
 * servidor. Os campos da Yampi são anuláveis porque a consulta de cupom é
 * opcional: sem credenciais, o ID do cupom é informado manualmente; já o
 * segredo do webhook é opcional no tipo, mas o endpoint responde 503 sem ele.
 */
export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_ACCESS_TTL_SECONDS: number;
  REFRESH_TTL_DAYS: number;
  CORS_ORIGINS: string[];
  COOKIE_SECURE: boolean;
  COOKIE_SAME_SITE: 'lax' | 'strict' | 'none';
  TRUST_PROXY: boolean;
  BODY_LIMIT_BYTES: number;
  WEBHOOK_BODY_LIMIT_BYTES: number;
  YAMPI_WEBHOOK_SECRET: string | null;
  YAMPI_TIMEZONE: string;
  YAMPI_API_BASE_URL: string;
  YAMPI_ALIAS: string | null;
  YAMPI_USER_TOKEN: string | null;
  YAMPI_USER_SECRET_KEY: string | null;
  // E-mail de boas-vindas: APP_URL é o link enviado ao profissional e o
  // SMTP é opcional (sem host/remetente o envio é pulado, sem erro).
  APP_URL: string;
  SMTP_HOST: string | null;
  SMTP_PORT: number;
  SMTP_SECURE: boolean;
  SMTP_USER: string | null;
  SMTP_PASSWORD: string | null;
  MAIL_FROM: string | null;
}

/**
 * Leitores primitivos do ambiente bruto. text() normaliza ausência: valor
 * indefinido, nulo ou só com espaços vira undefined, para o restante da
 * validação tratar "não configurado" de um jeito só. integer() e boolean()
 * aplicam padrão quando ausentes e acumulam erro (sem lançar na hora)
 * quando o valor presente é inválido ou está fora da faixa permitida.
 */
function text(raw: Record<string, unknown>, key: string): string | undefined {
  const value = raw[key];
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  return trimmed === '' ? undefined : trimmed;
}

function integer(
  raw: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
  errors: string[],
): number {
  const value = text(raw, key);
  if (value === undefined) return fallback;
  if (!/^-?\d+$/.test(value)) {
    errors.push(`${key} deve ser um número inteiro`);
    return fallback;
  }
  const parsed = Number(value);
  if (parsed < min || parsed > max) {
    errors.push(`${key} deve estar entre ${min} e ${max}`);
    return fallback;
  }
  return parsed;
}

function boolean(
  raw: Record<string, unknown>,
  key: string,
  fallback: boolean,
  errors: string[],
): boolean {
  const value = text(raw, key)?.toLowerCase();
  if (value === undefined) return fallback;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  errors.push(`${key} deve ser true ou false`);
  return fallback;
}

/**
 * Valida o ambiente bruto e devolve o AppEnv pronto para uso.
 * Entrada: mapa cru de variáveis (strings). Saída: objeto tipado com
 * padrões aplicados (porta, TTLs, limites de corpo, fuso da Yampi, URL base
 * da API Yampi sem barras finais). Efeito colateral: lança Error com a
 * lista completa de problemas se qualquer regra falhar — falhar cedo, na
 * subida, é melhor que aceitar requisição com configuração quebrada.
 */
export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const errors: string[] = [];

  const nodeEnv = text(raw, 'NODE_ENV') ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    errors.push('NODE_ENV deve ser development, test ou production');
  }
  const isProduction = nodeEnv === 'production';

  const databaseUrl = text(raw, 'DATABASE_URL');
  if (!databaseUrl) {
    errors.push('DATABASE_URL é obrigatória');
  } else if (!/^mysql:\/\//.test(databaseUrl)) {
    errors.push('DATABASE_URL deve ser uma URL mysql:// (MySQL/MariaDB)');
  }

  const jwtSecret = text(raw, 'JWT_SECRET');
  if (!jwtSecret) {
    errors.push('JWT_SECRET é obrigatória');
  } else if (jwtSecret.length < 32) {
    errors.push('JWT_SECRET deve ter pelo menos 32 caracteres');
  }

  const corsOrigins = (text(raw, 'CORS_ORIGINS') ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '');
  if (corsOrigins.length === 0) {
    errors.push('CORS_ORIGINS deve listar pelo menos uma origem');
  }
  for (const origin of corsOrigins) {
    // Allowlist de verdade: "*" com cookie de refresh seria abrir a API.
    if (origin === '*') {
      errors.push('CORS_ORIGINS não aceita "*" (a API usa cookie de refresh)');
      continue;
    }
    try {
      const url = new URL(origin);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        errors.push(`CORS_ORIGINS: origem inválida "${origin}"`);
      }
    } catch {
      errors.push(`CORS_ORIGINS: origem inválida "${origin}"`);
    }
  }

  const sameSite = (text(raw, 'COOKIE_SAME_SITE') ?? 'lax').toLowerCase();
  if (!['lax', 'strict', 'none'].includes(sameSite)) {
    errors.push('COOKIE_SAME_SITE deve ser lax, strict ou none');
  }
  const cookieSecure = boolean(raw, 'COOKIE_SECURE', isProduction, errors);
  if (sameSite === 'none' && !cookieSecure) {
    errors.push('COOKIE_SAME_SITE=none exige COOKIE_SECURE=true');
  }
  if (isProduction && !cookieSecure) {
    errors.push('COOKIE_SECURE deve ser true em produção (HTTPS)');
  }

  const timezone = text(raw, 'YAMPI_TIMEZONE') ?? 'America/Sao_Paulo';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    errors.push(`YAMPI_TIMEZONE inválida: "${timezone}"`);
  }

  const yampiAlias = text(raw, 'YAMPI_ALIAS') ?? null;
  const yampiToken = text(raw, 'YAMPI_USER_TOKEN') ?? null;
  const yampiSecretKey = text(raw, 'YAMPI_USER_SECRET_KEY') ?? null;
  const yampiConfigured = [yampiAlias, yampiToken, yampiSecretKey].filter(
    (value) => value !== null,
  ).length;
  if (yampiConfigured !== 0 && yampiConfigured !== 3) {
    errors.push(
      'YAMPI_ALIAS, YAMPI_USER_TOKEN e YAMPI_USER_SECRET_KEY devem ser definidas juntas ou nenhuma',
    );
  }

  const apiBaseUrl =
    text(raw, 'YAMPI_API_BASE_URL') ?? 'https://api.dooki.com.br/v2';
  try {
    const url = new URL(apiBaseUrl);
    if (isProduction && url.protocol !== 'https:') {
      errors.push('YAMPI_API_BASE_URL deve ser HTTPS em produção');
    }
  } catch {
    errors.push('YAMPI_API_BASE_URL inválida');
  }

  const appUrl = (text(raw, 'APP_URL') ?? 'https://sistema.exemplo.com').replace(/\/+$/, '');
  try {
    const url = new URL(appUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      errors.push('APP_URL deve ser uma URL http(s)');
    }
  } catch {
    errors.push('APP_URL inválida');
  }

  const env: AppEnv = {
    NODE_ENV: nodeEnv as AppEnv['NODE_ENV'],
    PORT: integer(raw, 'PORT', 3001, 1, 65535, errors),
    DATABASE_URL: databaseUrl ?? '',
    JWT_SECRET: jwtSecret ?? '',
    JWT_ACCESS_TTL_SECONDS: integer(
      raw,
      'JWT_ACCESS_TTL_SECONDS',
      900,
      60,
      3600,
      errors,
    ),
    REFRESH_TTL_DAYS: integer(raw, 'REFRESH_TTL_DAYS', 7, 1, 90, errors),
    CORS_ORIGINS: corsOrigins,
    COOKIE_SECURE: cookieSecure,
    COOKIE_SAME_SITE: sameSite as AppEnv['COOKIE_SAME_SITE'],
    TRUST_PROXY: boolean(raw, 'TRUST_PROXY', false, errors),
    BODY_LIMIT_BYTES: integer(
      raw,
      'BODY_LIMIT_BYTES',
      1_048_576,
      1024,
      10_485_760,
      errors,
    ),
    WEBHOOK_BODY_LIMIT_BYTES: integer(
      raw,
      'WEBHOOK_BODY_LIMIT_BYTES',
      2_097_152,
      1024,
      10_485_760,
      errors,
    ),
    YAMPI_WEBHOOK_SECRET: text(raw, 'YAMPI_WEBHOOK_SECRET') ?? null,
    YAMPI_TIMEZONE: timezone,
    YAMPI_API_BASE_URL: apiBaseUrl.replace(/\/+$/, ''),
    YAMPI_ALIAS: yampiAlias,
    YAMPI_USER_TOKEN: yampiToken,
    YAMPI_USER_SECRET_KEY: yampiSecretKey,
    APP_URL: appUrl,
    // SMTP opcional: sem SMTP_HOST/MAIL_FROM o e-mail de boas-vindas é
    // pulado com log, sem derrubar cadastro nem a API.
    SMTP_HOST: text(raw, 'SMTP_HOST') ?? null,
    SMTP_PORT: integer(raw, 'SMTP_PORT', 587, 1, 65535, errors),
    SMTP_SECURE: boolean(raw, 'SMTP_SECURE', false, errors),
    SMTP_USER: text(raw, 'SMTP_USER') ?? null,
    SMTP_PASSWORD: text(raw, 'SMTP_PASSWORD') ?? null,
    MAIL_FROM: text(raw, 'MAIL_FROM') ?? null,
  };

  if (errors.length > 0) {
    throw new Error(
      `Configuração de ambiente inválida:\n- ${errors.join('\n- ')}`,
    );
  }
  return env;
}
