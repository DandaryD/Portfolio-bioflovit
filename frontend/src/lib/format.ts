/**
 * Formatação de dinheiro, datas e inteiros para exibição em pt-BR.
 *
 * Papel no sistema: a API envia dinheiro como string decimal (Decimal do
 * banco) e datas em ISO 8601 UTC. Aqui esses valores viram texto de tela
 * ("R$ 1.234,56", "16/12/2026") SEM passar por ponto flutuante: a
 * conversão usa BigInt e manipulação de string, porque Number/parseFloat
 * perderiam precisão em valores grandes. Entrada inválida/ausente vira
 * "—": a tela nunca inventa um valor.
 */

/**
 * Formatação de dinheiro e datas.
 *
 * Dinheiro chega da API como string decimal (Decimal(12,2) no MySQL).
 * A formatação é feita com BigInt e manipulação de string — nunca com
 * `Number`/`parseFloat`, que perderiam precisão em valores grandes.
 */

// Aceita apenas decimal "puro" da API: sinal opcional, parte inteira e
// fração opcional separada por ponto (sem vírgula nem milhar).
const DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;

/**
 * Converte uma string decimal ("1234.5", "0.10", "-99.999") em centavos
 * (BigInt), arredondando meio-para-cima (em módulo) quando há mais de
 * duas casas. Retorna null para entradas inválidas.
 */
export function decimalToCents(value: string): bigint | null {
  const match = DECIMAL_PATTERN.exec(value.trim());
  if (!match) return null;
  const [, sign, integerPart, fractionPart = ""] = match;

  const centsDigits = (fractionPart + "00").slice(0, 2);
  const remainder = fractionPart.slice(2);
  let cents = BigInt(integerPart) * 100n + BigInt(centsDigits);

  // Arredonda se a primeira casa descartada for >= 5.
  if (remainder.length > 0 && remainder[0] >= "5") {
    cents += 1n;
  }
  return sign === "-" ? -cents : cents;
}

// Agrupa dígitos de 3 em 3 com "." (milhar pt-BR), só com strings:
// ex.: "1234567" -> "1.234.567".
function groupThousands(digits: string): string {
  let result = "";
  let rest = digits;
  while (rest.length > 3) {
    result = `.${rest.slice(-3)}${result}`;
    rest = rest.slice(0, -3);
  }
  return `${rest}${result}`;
}

/**
 * Formata centavos (BigInt) como moeda pt-BR: sinal, "R$ ", reais com
 * milhar e ",CC" com dois dígitos. É a base de formatBRL/formatLineTotal
 * e também formata o valor da bolsa (guardado em centavos inteiros).
 */
export function formatBRLFromCents(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const reais = absolute / 100n;
  const centavos = absolute % 100n;
  const formatted = `${groupThousands(reais.toString())},${centavos
    .toString()
    .padStart(2, "0")}`;
  return negative ? `-R$ ${formatted}` : `R$ ${formatted}`;
}

/** "1234567.89" → "R$ 1.234.567,89". Inválido → "—" (nunca inventa valor). */
export function formatBRL(value: string | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const cents = decimalToCents(value);
  return cents === null ? "—" : formatBRLFromCents(cents);
}

/** Total de um item (preço unitário × quantidade), sem ponto flutuante. */
export function formatLineTotal(unitPrice: string, quantity: number): string {
  const cents = decimalToCents(unitPrice);
  if (cents === null || !Number.isInteger(quantity)) return "—";
  return formatBRLFromCents(cents * BigInt(quantity));
}

// Formatadores Intl reutilizáveis (criar Intl.DateTimeFormat é caro;
// instanciar uma vez no módulo evita custo a cada linha de tabela).
const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

// Data ISO -> "dd/mm/aaaa" no fuso do navegador; null/inválida -> "—".
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

// Data/hora ISO -> "dd/mm/aaaa, hh:mm"; null/inválida -> "—".
// Usado em pedidos (feito/pago em) e solicitações.
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : dateTimeFormatter.format(date);
}

// Inteiro com separador de milhar pt-BR (contagens de dashboard/listas).
export function formatInteger(value: number): string {
  return new Intl.NumberFormat("pt-BR").format(value);
}
