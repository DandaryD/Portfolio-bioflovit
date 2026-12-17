/**
 * Schemas Zod dos formulários e conversores formulário -> corpo da API.
 *
 * Papel no sistema: valida no navegador (react-hook-form + zodResolver)
 * tudo o que os painéis enviam — login, troca de senha, representantes,
 * profissionais, cupons e solicitações de amostra/bolsa — com mensagens
 * em pt-BR e as MESMAS regras/limites dos DTOs do backend. É ergonomia,
 * não segurança: a autoridade continua sendo o backend, e erros da API
 * são exibidos como vieram. Regras de domínio refletidas aqui:
 *  - sem CRM universal (tipo profissional, tipo de registro, número e UF
 *    independentes);
 *  - cupom Yampi: código (3-40, sem espaços) e ID externo (string de
 *    dígitos positiva) sempre andam juntos; o cupom é criado manualmente
 *    na Yampi e só registrado aqui;
 *  - representante não escolhe nem transfere profissional: o vínculo é
 *    forçado pelo backend (representativeId só vai quando é admin);
 *  - dinheiro da bolsa é convertido para centavos inteiros, sem float.
 */

import { z } from "zod";
import { BRAZILIAN_STATES } from "@/lib/constants";
import type {
  CreateCouponInput,
  CreateRequestInput,
  CreateProfessionalInput,
  CreateRepresentativeInput,
  UpdateProfessionalInput,
} from "@/types/api";

/**
 * Schemas Zod espelhando o contrato da API.
 *
 * A validação do frontend é ergonomia; a autoridade continua sendo o
 * backend (DTOs estritos). Erros da API são exibidos como vieram.
 * Não há CRM universal: tipo profissional, tipo de registro, número e UF
 * são campos independentes, como no modelo de dados.
 */

// Valores aceitos de tipo profissional (espelham o enum da API);
// `as const` faz o z.enum inferir a união literal correta.
export const PROFESSIONAL_TYPE_VALUES = [
  "PHYSICIAN",
  "NUTRITIONIST",
  "DENTIST",
  "PHYSIOTHERAPIST",
  "PSYCHOLOGIST",
  "NURSE",
  "PHARMACIST",
  "OTHER",
] as const;

// Valores aceitos de tipo de registro (CRM/CRN/CRO/.../OTHER).
export const REGISTRATION_TYPE_VALUES = [
  "CRM",
  "CRN",
  "CRO",
  "CREFITO",
  "CRP",
  "COREN",
  "CRF",
  "OTHER",
] as const;

// Nome: trim, 2-150 caracteres (mesmo limite do DTO).
const nameSchema = z
  .string()
  .trim()
  .min(2, "Informe o nome completo.")
  .max(150, "Nome muito longo.");

// E-mail: trim + minúsculas antes de validar (cadastro e login tratam
// maiúsculas da mesma forma), formato válido, até 254 caracteres.
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Informe um e-mail válido.")
  .max(254, "E-mail muito longo.");

// Senha (inicial ou nova): 8-128 caracteres. O hash (Argon2id) e a
// conferência são do backend; aqui só tamanho, sem regra de composição.
export const passwordSchema = z
  .string()
  .min(8, "A senha deve ter pelo menos 8 caracteres.")
  .max(128, "Senha muito longa.");

/**
 * Valida WhatsApp espelhando a normalização do backend: só caracteres de
 * telefone, remove prefixo internacional "00", número brasileiro de
 * 10/11 dígitos (DDD + número) ganha o 55, e o resultado final deve ter
 * 12-15 dígitos começando com 1-9 (formato internacional).
 */
function isValidWhatsapp(value: string): boolean {
  if (!/^[+()\-.\s\d]+$/.test(value)) return false;
  // Mesma normalização do DTO do backend: 00 inicial sai, número brasileiro
  // de 10/11 dígitos ganha o 55, e o resultado tem 12 a 15 dígitos.
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return /^[1-9]\d{11,14}$/.test(digits);
}

// WhatsApp obrigatório (profissional): precisa passar em isValidWhatsapp.
const whatsappSchema = z
  .string()
  .trim()
  .refine(isValidWhatsapp, "Informe um WhatsApp válido, com DDD.");

// WhatsApp opcional (representante): vazio é aceito; preenchido, valida
// igual ao obrigatório. O conversor omite o campo quando vazio.
const optionalWhatsappSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || isValidWhatsapp(value),
    "Informe um WhatsApp válido, com DDD.",
  );

// Mesmo limite do DTO e da Yampi: 3 a 40 caracteres, sem espaços.
export function isValidCouponCode(value: string): boolean {
  return /^\S{3,40}$/.test(value.trim());
}

/** ID externo da Yampi: string de dígitos, positivo (BigInt no banco). */
export function isValidYampiId(value: string): boolean {
  // Sem zeros à esquerda e dentro do BIGINT assinado do MySQL, como no DTO.
  return (
    /^[1-9]\d*$/.test(value) && BigInt(value) <= 9_223_372_036_854_775_807n
  );
}

// Código do cupom obrigatório: trim + isValidCouponCode (3-40, sem
// espaços). A conversão para maiúsculas acontece no conversor.
export const couponCodeSchema = z
  .string()
  .trim()
  .min(1, "Informe o código do cupom.")
  .refine(
    isValidCouponCode,
    "O código do cupom deve ter de 3 a 40 caracteres, sem espaços.",
  );

// ID do cupom na Yampi obrigatório: string de dígitos positiva dentro
// do BIGINT (ver isValidYampiId). Nunca vira number (precisão).
export const yampiIdSchema = z
  .string()
  .trim()
  .min(1, "Informe o ID do cupom na Yampi.")
  .refine(isValidYampiId, "O ID da Yampi deve ser um número inteiro positivo.");

/* ------------------------------------------------------------------ */
/* Login e senha                                                       */
/* ------------------------------------------------------------------ */

// Login: e-mail normalizado + senha não vazia (a conferência real é do
// backend; senha errada volta como erro da API, sem revelar o motivo).
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe a senha.").max(128, "Senha muito longa."),
});
export type LoginForm = z.infer<typeof loginSchema>;

// Troca de senha: atual obrigatória, nova pela passwordSchema, e dois
// refinamentos cruzados — confirmação igual à nova e nova diferente da
// atual — com o erro apontado no campo certo (path).
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe a senha atual.").max(128, "Senha muito longa."),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Repita a nova senha."),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "A confirmação não confere com a nova senha.",
    path: ["confirmPassword"],
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: "A nova senha deve ser diferente da atual.",
    path: ["newPassword"],
  });
export type ChangePasswordForm = z.infer<typeof changePasswordSchema>;

/* ------------------------------------------------------------------ */
/* Representantes                                                      */
/* ------------------------------------------------------------------ */

// Cadastro de representante (admin): nome, e-mail, senha inicial e
// WhatsApp opcional. Sem cadastro público: só o admin cria contas.
export const representativeCreateSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  whatsapp: optionalWhatsappSchema,
});
export type RepresentativeCreateForm = z.infer<typeof representativeCreateSchema>;

// Edição de representante (admin): sem senha (troca é pelo próprio
// usuário) e com `active` — desativar preserva o histórico, sem exclusão.
export const representativeEditSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  whatsapp: optionalWhatsappSchema,
  active: z.boolean(),
});
export type RepresentativeEditForm = z.infer<typeof representativeEditSchema>;

// Perfil do próprio representante: só nome e WhatsApp; e-mail de acesso
// só muda pelo admin.
export const representativeProfileSchema = z.object({
  name: nameSchema,
  whatsapp: optionalWhatsappSchema,
});
export type RepresentativeProfileForm = z.infer<typeof representativeProfileSchema>;

// Formulário -> POST /representatives. WhatsApp vazio é OMITIDO (não vai
// string vazia), para o backend aplicar o padrão (null).
export function toCreateRepresentativeInput(
  values: RepresentativeCreateForm,
): CreateRepresentativeInput {
  return {
    name: values.name,
    email: values.email,
    password: values.password,
    ...(values.whatsapp ? { whatsapp: values.whatsapp } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Profissionais                                                       */
/* ------------------------------------------------------------------ */

/**
 * Campos comuns de criação/edição de profissional. Destaques:
 * especialidade 2-150; tipo profissional e tipo de registro como enums
 * independentes; número de registro validado já normalizado (sem
 * pontos/espaços, maiúsculas, letras/dígitos/hífen/barra, até 40); UF
 * restrita à lista brasileira; representativeId como string (a
 * obrigatoriedade depende de quem cadastra — ver requireRepresentative).
 */
const professionalBaseShape = {
  name: nameSchema,
  email: emailSchema,
  whatsapp: whatsappSchema,
  specialty: z
    .string()
    .trim()
    .min(2, "Informe a especialidade.")
    .max(150, "Especialidade muito longa."),
  professionalType: z.enum(PROFESSIONAL_TYPE_VALUES, {
    message: "Selecione o tipo profissional.",
  }),
  registrationType: z.enum(REGISTRATION_TYPE_VALUES, {
    message: "Selecione o tipo de registro.",
  }),
  registrationNumber: z
    .string()
    .trim()
    .min(1, "Informe o número do registro.")
    .refine(
      // Mesma normalização do backend: pontos/espaços saem, maiúsculas,
      // letras/dígitos/hífen/barra, até 40 caracteres já normalizado.
      (value) =>
        /^[A-Z0-9][A-Z0-9/-]{0,39}$/.test(
          value.toUpperCase().replace(/[\s.]+/g, ""),
        ),
      "Número de registro inválido.",
    ),
  registrationState: z.enum(BRAZILIAN_STATES, {
    message: "Selecione a UF do registro.",
  }),
  representativeId: z.string().trim(),
};

// Refinamento condicional: admin precisa escolher o representante;
// representante não (vínculo forçado pelo backend, campo nem aparece).
function requireRepresentative(
  values: { representativeId: string },
  ctx: z.RefinementCtx,
  required: boolean,
): void {
  if (required && values.representativeId === "") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["representativeId"],
      message: "Selecione o representante responsável.",
    });
  }
}

/**
 * Criação de profissional. `requireRep` é true para o admin; para o
 * representante o vínculo é forçado pelo backend e o campo nem aparece.
 * O cupom inicial é opcional, mas código e ID Yampi andam juntos.
 */
export function professionalCreateSchema(requireRep: boolean) {
  return z
    .object({
      ...professionalBaseShape,
      password: passwordSchema,
      couponCode: z.string().trim(),
      couponYampiPromocodeId: z.string().trim(),
    })
    .superRefine((values, ctx) => {
      requireRepresentative(values, ctx, requireRep);
      const hasCode = values.couponCode !== "";
      const hasId = values.couponYampiPromocodeId !== "";
      if (hasCode && !isValidCouponCode(values.couponCode)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["couponCode"],
          message: "O código do cupom deve ter de 3 a 40 caracteres, sem espaços.",
        });
      }
      if (hasId && !isValidYampiId(values.couponYampiPromocodeId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["couponYampiPromocodeId"],
          message: "O ID da Yampi deve ser um número inteiro positivo.",
        });
      }
      if (hasCode && !hasId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["couponYampiPromocodeId"],
          message:
            "Informe o ID do cupom na Yampi (ou use “Buscar ID na Yampi”).",
        });
      }
      if (hasId && !hasCode) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["couponCode"],
          message: "Informe o código do cupom.",
        });
      }
    });
}
export type ProfessionalCreateForm = z.infer<
  ReturnType<typeof professionalCreateSchema>
>;

// Edição de profissional: base + `active` (desativar preserva cupons e
// pedidos), sem senha e sem cupom (cupom se gerencia no painel de cupons).
// requireRep segue a mesma regra da criação.
export function professionalEditSchema(requireRep: boolean) {
  return z
    .object({ ...professionalBaseShape, active: z.boolean() })
    .superRefine((values, ctx) => requireRepresentative(values, ctx, requireRep));
}
export type ProfessionalEditForm = z.infer<
  ReturnType<typeof professionalEditSchema>
>;

// Perfil do próprio profissional: nome, WhatsApp (obrigatório) e
// especialidade. Registro/e-mail/representante não são editáveis por ele.
export const professionalProfileSchema = z.object({
  name: nameSchema,
  whatsapp: whatsappSchema,
  specialty: professionalBaseShape.specialty,
});
export type ProfessionalProfileForm = z.infer<typeof professionalProfileSchema>;

/**
 * Formulário -> POST /professionals. `includeRepresentative` só é true
 * para o admin; para o representante o campo é omitido e o backend força
 * o vínculo. Cupom inicial, se informado, vai aninhado com código em
 * maiúsculas e o ID Yampi como string.
 */
export function toCreateProfessionalInput(
  values: ProfessionalCreateForm,
  includeRepresentative: boolean,
): CreateProfessionalInput {
  return {
    name: values.name,
    email: values.email,
    password: values.password,
    whatsapp: values.whatsapp,
    specialty: values.specialty,
    professionalType: values.professionalType,
    registrationType: values.registrationType,
    registrationNumber: values.registrationNumber,
    registrationState: values.registrationState,
    ...(includeRepresentative
      ? { representativeId: values.representativeId }
      : {}),
    ...(values.couponCode
      ? {
          coupon: {
            code: values.couponCode.toUpperCase(),
            yampiPromocodeId: values.couponYampiPromocodeId,
          },
        }
      : {}),
  };
}

// Formulário -> PATCH /professionals/:id. representativeId só vai para o
// admin (transferência); representante nunca transfere profissional.
export function toUpdateProfessionalInput(
  values: ProfessionalEditForm,
  includeRepresentative: boolean,
): UpdateProfessionalInput {
  return {
    name: values.name,
    email: values.email,
    whatsapp: values.whatsapp,
    specialty: values.specialty,
    professionalType: values.professionalType,
    registrationType: values.registrationType,
    registrationNumber: values.registrationNumber,
    registrationState: values.registrationState,
    active: values.active,
    ...(includeRepresentative
      ? { representativeId: values.representativeId }
      : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Cupons                                                              */
/* ------------------------------------------------------------------ */

// Registro de cupom já existente na Yampi: profissional dono, código,
// ID Yampi e situação inicial (ativo/inativo no BioFlovit).
export const couponCreateSchema = z.object({
  professionalId: z.string().trim().min(1, "Selecione o profissional."),
  code: couponCodeSchema,
  yampiPromocodeId: yampiIdSchema,
  active: z.boolean(),
});
export type CouponCreateForm = z.infer<typeof couponCreateSchema>;

// Edição de cupom: código/ID/situação. O profissional dono não muda por
// aqui; corrigir código/ID pode atribuir pedidos pendentes (backend).
export const couponEditSchema = z.object({
  code: couponCodeSchema,
  yampiPromocodeId: yampiIdSchema,
  active: z.boolean(),
});
export type CouponEditForm = z.infer<typeof couponEditSchema>;

// Formulário -> POST /coupons, com código normalizado p/ maiúsculas.
export function toCreateCouponInput(values: CouponCreateForm): CreateCouponInput {
  return {
    professionalId: values.professionalId,
    code: values.code.toUpperCase(),
    yampiPromocodeId: values.yampiPromocodeId,
    active: values.active,
  };
}

/* ------------------------------------------------------------------ */
/* Solicitações (amostra e bolsa de congresso/evento)                  */
/* ------------------------------------------------------------------ */

/** "1.500,00" / "1500.00" / "1500" -> centavos inteiros, sem float. */
export function reaisToCents(value: string): number | null {
  const cleaned = value.trim().replace(/^R\$\s*/, "");
  const match = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:[,.](\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const reais = Number(match[1].replace(/\./g, ""));
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  const total = reais * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

// Solicitação de amostra: produto (2-200), quantidade inteira 1-10000
// (coerce: o input numérico pode vir como string) e observações até 1000.
export const sampleRequestSchema = z.object({
  productName: z.string().trim().min(2, "Informe o produto.").max(200),
  quantity: z.coerce
    .number({ invalid_type_error: "Informe a quantidade." })
    .int("Quantidade deve ser um número inteiro.")
    .min(1, "Quantidade deve ser no mínimo 1.")
    .max(10000, "Quantidade muito alta."),
  notes: z.string().trim().max(1000),
});
export type SampleRequestForm = z.infer<typeof sampleRequestSchema>;

// Solicitação de bolsa: evento (2-200), data AAAA-MM-DD (input date),
// local opcional (até 200), valor em reais como texto validado por
// reaisToCents (> 0) e justificativa opcional (até 2000).
export const congressRequestSchema = z.object({
  eventName: z.string().trim().min(2, "Informe o congresso ou evento.").max(200),
  eventDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do evento."),
  eventLocation: z.string().trim().max(200),
  amountReais: z
    .string()
    .trim()
    .refine(
      (value) => {
        const cents = reaisToCents(value);
        return cents !== null && cents > 0;
      },
      "Informe um valor válido maior que zero, ex.: 1.500,00.",
    ),
  justification: z.string().trim().max(2000),
});
export type CongressRequestForm = z.infer<typeof congressRequestSchema>;

// Formulário -> POST /requests com type SAMPLE; observações vazias são
// omitidas do corpo.
export function toSampleRequestInput(values: SampleRequestForm): CreateRequestInput {
  return {
    type: "SAMPLE",
    productName: values.productName,
    quantity: values.quantity,
    ...(values.notes ? { notes: values.notes } : {}),
  };
}

// Formulário -> POST /requests com type CONGRESS; valor convertido para
// requestedAmountCents (centavos inteiros) e opcionais vazios omitidos.
export function toCongressRequestInput(
  values: CongressRequestForm,
): CreateRequestInput {
  return {
    type: "CONGRESS",
    eventName: values.eventName,
    eventDate: values.eventDate,
    ...(values.eventLocation ? { eventLocation: values.eventLocation } : {}),
    requestedAmountCents: reaisToCents(values.amountReais) ?? 0,
    ...(values.justification ? { justification: values.justification } : {}),
  };
}
