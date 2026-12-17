/**
 * Montagem do link de WhatsApp usado pelo ADMIN para falar com o
 * profissional sobre uma solicitação (amostra ou bolsa de congresso).
 *
 * Papel no sistema: normaliza o número cadastrado, gera o link wa.me com
 * mensagem pronta e monta essa mensagem sem dados sensíveis (só primeiro
 * nome e tipo da solicitação). Número ausente/inválido retorna null — a
 * tela então mostra o botão desabilitado, em vez de um link quebrado.
 * Nenhuma mensagem é enviada pelo sistema: o clique abre o WhatsApp do
 * próprio admin, que confirma o envio manualmente.
 */

/**
 * Link de contato via WhatsApp para o admin falar com o profissional.
 * Normaliza o número cadastrado: só dígitos, com código do país 55
 * quando o cadastro traz só DDD + número (10 ou 11 dígitos).
 * Retorna null para número ausente ou inválido.
 */
export function normalizeWhatsappNumber(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (
    (digits.length === 12 || digits.length === 13) &&
    digits.startsWith("55")
  ) {
    return digits;
  }
  return null;
}

/**
 * Entradas: número cadastrado (qualquer máscara) e texto da mensagem.
 * Saída: URL https://wa.me/<numero>?text=<mensagem codificada>, ou null
 * se o número não normalizar. encodeURIComponent garante acentos/quebras
 * seguros na URL.
 */
export function whatsappLink(
  raw: string | null | undefined,
  message: string,
): string | null {
  const number = normalizeWhatsappNumber(raw);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/**
 * Mensagem inicial pronta conforme o tipo: cita "sua solicitação de
 * amostra" ou "sua solicitação de bolsa para congresso/evento", usando só
 * o primeiro nome do profissional. Sem valores, datas ou dados pessoais.
 */
export function requestWhatsappMessage(
  professionalName: string,
  type: "SAMPLE" | "CONGRESS",
): string {
  const firstName = professionalName.trim().split(/\s+/)[0] || "";
  const subject =
    type === "SAMPLE"
      ? "sua solicitação de amostra"
      : "sua solicitação de bolsa para congresso/evento";
  return `Olá${firstName ? `, ${firstName}` : ""}! Aqui é da BioFlovit. Estou entrando em contato sobre ${subject} registrada no sistema. Podemos conversar por aqui?`;
}
