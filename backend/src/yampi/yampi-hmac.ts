/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/yampi/yampi-hmac.ts
 * ------------------------------------------------------------
 * Assinatura HMAC e chave de idempotência do webhook da Yampi.
 *
 * Papel no sistema: funções puras de criptografia do recebimento. A Yampi
 * assina o corpo bruto com HMAC-SHA256 usando o segredo do webhook e manda
 * o resultado em Base64 no cabeçalho; conferir essa assinatura é o que
 * autentica um endpoint público sem login. O hash SHA-256 do corpo vira a
 * chave de idempotência: reenvio idêntico é reconhecido e não processa de
 * novo.
 *
 * Comparação em tempo constante (timingSafeEqual) para a resposta não vazar,
 * pelo tempo, quantos bytes da assinatura estavam certos.
 * ============================================================
 */

import { createHash, createHmac, timingSafeEqual } from 'crypto';

/**
 * Assinatura de webhook da Yampi: header X-Yampi-Hmac-SHA256 com o
 * HMAC-SHA256 do corpo BRUTO, em Base64 sobre o binário.
 * (https://docs.yampi.com.br/apps/criacao-e-configuracao/seguranca)
 *
 * O corpo tem de ser exatamente o recebido: desserializar e serializar de
 * novo muda espaçamento e ordem de chaves e a assinatura deixa de bater. Por
 * isso a rota do webhook usa parser raw, e o JSON só é lido depois daqui.
 */
/**
 * Confere a assinatura recebida contra o HMAC-SHA256 do corpo bruto.
 * Entradas: bytes exatos recebidos, cabeçalho (pode faltar) e segredo do
 * ambiente. Saída: true só se o Base64 recebido tiver o mesmo tamanho e os
 * mesmos bytes do esperado. Assinatura ausente, ilegível ou de outro tamanho
 * devolve false sem lançar — quem chama traduz para 401 e não grava nada.
 */
export function verifyYampiSignature(
  rawBody: Buffer,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  let received: Buffer;
  try {
    received = Buffer.from(signature.trim(), 'base64');
  } catch {
    return false;
  }
  // timingSafeEqual exige o mesmo tamanho; tamanho diferente já é inválido.
  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}

/** Chave de idempotência: SHA-256 dos bytes brutos recebidos. */
/**
 * SHA-256 hexadecimal dos bytes brutos: identidade do envio para a tabela de
 * auditoria/idempotência. Mesmo corpo, mesmo hash, independente de quando o
 * reenvio chegar.
 */
export function hashWebhookBody(rawBody: Buffer): string {
  return createHash('sha256').update(rawBody).digest('hex');
}
