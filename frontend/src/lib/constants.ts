/**
 * Constantes de apresentação do frontend: rótulos em pt-BR dos enums da
 * API, lista de UFs e tamanho de página das listas.
 *
 * Papel no sistema: traduz os valores estáveis do contrato (ex.:
 * PHYSICIAN, CRM, SAMPLE) para texto de tela em um único lugar, para
 * selects, tabelas e badges não repetirem traduções divergentes. Não há
 * regra de negócio aqui — quem valida é o backend; isto é só exibição.
 * Importante: não existe "CRM universal": tipo profissional, tipo de
 * registro, número e UF são campos independentes (médico/CRM,
 * nutricionista/CRN, dentista/CRO etc.).
 */

import type { ProfessionalRequestStatus, ProfessionalRequestType, ProfessionalType, RegistrationType, Role } from "@/types/api";

// Categorias de profissional de saúde aceitas no cadastro, com rótulo
// pt-BR para o select. Os `value` são os enums exatos da API.
export const PROFESSIONAL_TYPES: { value: ProfessionalType; label: string }[] = [
  { value: "PHYSICIAN", label: "Médico(a)" },
  { value: "NUTRITIONIST", label: "Nutricionista" },
  { value: "DENTIST", label: "Dentista" },
  { value: "PHYSIOTHERAPIST", label: "Fisioterapeuta" },
  { value: "PSYCHOLOGIST", label: "Psicólogo(a)" },
  { value: "NURSE", label: "Enfermeiro(a)" },
  { value: "PHARMACIST", label: "Farmacêutico(a)" },
  { value: "OTHER", label: "Outro profissional de saúde" },
];

// Conselhos/tipos de registro profissional (CRM, CRN, CRO, CREFITO,
// CRP, COREN, CRF, outro). Independente do tipo profissional.
export const REGISTRATION_TYPES: { value: RegistrationType; label: string }[] = [
  { value: "CRM", label: "CRM" },
  { value: "CRN", label: "CRN" },
  { value: "CRO", label: "CRO" },
  { value: "CREFITO", label: "CREFITO" },
  { value: "CRP", label: "CRP" },
  { value: "COREN", label: "COREN" },
  { value: "CRF", label: "CRF" },
  { value: "OTHER", label: "Outro" },
];

// UFs brasileiras (26 estados + DF) para o select de UF do registro.
// `as const` permite derivar o tipo BrazilianState abaixo.
export const BRAZILIAN_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
] as const;

export type BrazilianState = (typeof BRAZILIAN_STATES)[number];

// Rótulo pt-BR de cada papel, para cabeçalhos/perfil.
export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrador",
  REPRESENTATIVE: "Representante",
  PROFESSIONAL: "Profissional de saúde",
};

// Rótulo do tipo profissional; se vier valor desconhecido da API,
// devolve o próprio valor em vez de quebrar a tela.
export function professionalTypeLabel(value: ProfessionalType): string {
  return PROFESSIONAL_TYPES.find((t) => t.value === value)?.label ?? value;
}

// Idem para o tipo de registro (CRM/CRN/...).
export function registrationTypeLabel(value: RegistrationType): string {
  return REGISTRATION_TYPES.find((t) => t.value === value)?.label ?? value;
}

/** Ex.: "CRM 123456/SP". CRM não é universal; o tipo vem do cadastro. */
export function formatRegistration(
  type: RegistrationType,
  number: string,
  state: string,
): string {
  return `${registrationTypeLabel(type)} ${number}/${state}`;
}

// Itens por página nas listas operacionais (tabelas paginadas).
// Selects usam fetchAllPages e não dependem deste tamanho.
export const PAGE_SIZE = 20;

// Tipos de solicitação do profissional: amostra de produto (SAMPLE) e
// bolsa para congresso/evento (CONGRESS).
export const REQUEST_TYPE_LABELS: Record<ProfessionalRequestType, string> = {
  SAMPLE: "Amostra de produto",
  CONGRESS: "Bolsa para congresso/evento",
};

// Ciclo de vida da solicitação: pendente -> aprovada/recusada ->
// concluída (FULFILLED, após aprovada). Só o admin muda o status.
export const REQUEST_STATUS_LABELS: Record<ProfessionalRequestStatus, string> = {
  PENDING: "Pendente",
  APPROVED: "Aprovada",
  REJECTED: "Recusada",
  FULFILLED: "Concluída",
};
