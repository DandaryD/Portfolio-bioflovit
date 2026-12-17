/**
 * Testes dos schemas Zod e conversores (lib/schemas.ts).
 *
 * Cenários principais: cadastro aceita nutricionista/CRN e as demais
 * categorias (sem CRM universal); representante é exigido do admin, mas
 * não do representante (vínculo forçado pelo backend); cupom inicial é
 * opcional, porém código e ID Yampi andam juntos; UF inválida, WhatsApp
 * curto e senha curta são recusados; conversores montam o corpo certo
 * (sem representativeId p/ representante, código em maiúsculas, edição
 * sem transferência); cupom valida código/ID como string de dígitos;
 * troca de senha exige confirmação igual e senha diferente da atual;
 * solicitações validam amostra (quantidade >= 1) e bolsa (reais ->
 * centavos sem float, corpo com requestedAmountCents).
 * Dados são fictícios de teste.
 */

import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  couponCreateSchema,
  isValidYampiId,
  congressRequestSchema,
  professionalCreateSchema,
  reaisToCents,
  sampleRequestSchema,
  toCongressRequestInput,
  toCreateProfessionalInput,
  toUpdateProfessionalInput,
  type ProfessionalCreateForm,
} from "@/lib/schemas";

// Profissional fictícia válida (nutricionista/CRN) reutilizada como base
// e variada por cenário com spread.
const nutritionist: ProfessionalCreateForm = {
  name: "Ana Souza",
  email: "ANA@Exemplo.com.br",
  password: "senha-inicial",
  whatsapp: "(11) 99999-9999",
  specialty: "Nutrição clínica",
  professionalType: "NUTRITIONIST",
  registrationType: "CRN",
  registrationNumber: "12345",
  registrationState: "SP",
  representativeId: "",
  couponCode: "",
  couponYampiPromocodeId: "",
};

describe("cadastro de profissional", () => {
  it("aceita nutricionista com CRN: CRM não é universal", () => {
    const result = professionalCreateSchema(false).safeParse(nutritionist);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("ana@exemplo.com.br");
      expect(result.data.registrationType).toBe("CRN");
    }
  });

  it("aceita as demais categorias do contrato", () => {
    const combos = [
      ["PHYSICIAN", "CRM"],
      ["DENTIST", "CRO"],
      ["PHYSIOTHERAPIST", "CREFITO"],
      ["PSYCHOLOGIST", "CRP"],
      ["NURSE", "COREN"],
      ["PHARMACIST", "CRF"],
      ["OTHER", "OTHER"],
    ] as const;
    for (const [professionalType, registrationType] of combos) {
      const result = professionalCreateSchema(false).safeParse({
        ...nutritionist,
        professionalType,
        registrationType,
      });
      expect(result.success, `${professionalType}/${registrationType}`).toBe(true);
    }
  });

  it("exige representante para o admin, mas não para o representante", () => {
    expect(professionalCreateSchema(true).safeParse(nutritionist).success).toBe(false);
    expect(
      professionalCreateSchema(true).safeParse({
        ...nutritionist,
        representativeId: "rep-1",
      }).success,
    ).toBe(true);
    expect(professionalCreateSchema(false).safeParse(nutritionist).success).toBe(true);
  });

  it("cupom inicial é opcional, mas código e ID Yampi andam juntos", () => {
    const schema = professionalCreateSchema(false);
    expect(schema.safeParse({ ...nutritionist, couponCode: "ANA10" }).success).toBe(false);
    expect(
      schema.safeParse({ ...nutritionist, couponYampiPromocodeId: "987" }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        ...nutritionist,
        couponCode: "ANA10",
        couponYampiPromocodeId: "987",
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        ...nutritionist,
        couponCode: "ANA 10!",
        couponYampiPromocodeId: "987",
      }).success,
    ).toBe(false);
  });

  it("rejeita UF inválida, WhatsApp curto e senha curta", () => {
    const schema = professionalCreateSchema(false);
    expect(schema.safeParse({ ...nutritionist, registrationState: "XX" }).success).toBe(false);
    expect(schema.safeParse({ ...nutritionist, whatsapp: "9999-9999" }).success).toBe(false);
    expect(schema.safeParse({ ...nutritionist, password: "curta" }).success).toBe(false);
  });

  it("monta o corpo da API sem representativeId para representante e com cupom maiúsculo", () => {
    const values = {
      ...nutritionist,
      representativeId: "rep-que-nao-deve-ir",
      couponCode: "ana10",
      couponYampiPromocodeId: "9223372036854775807",
    };
    const asRepresentative = toCreateProfessionalInput(values, false);
    expect(asRepresentative).not.toHaveProperty("representativeId");
    // ID Yampi continua string, sem perda de precisão de BigInt.
    expect(asRepresentative.coupon).toEqual({
      code: "ANA10",
      yampiPromocodeId: "9223372036854775807",
    });

    const asAdmin = toCreateProfessionalInput(values, true);
    expect(asAdmin.representativeId).toBe("rep-que-nao-deve-ir");
    expect(toCreateProfessionalInput(nutritionist, false)).not.toHaveProperty("coupon");
  });

  it("edição por representante nunca envia representativeId (sem transferência)", () => {
    const input = toUpdateProfessionalInput(
      {
        name: nutritionist.name,
        email: nutritionist.email,
        whatsapp: nutritionist.whatsapp,
        specialty: nutritionist.specialty,
        professionalType: nutritionist.professionalType,
        registrationType: nutritionist.registrationType,
        registrationNumber: nutritionist.registrationNumber,
        registrationState: nutritionist.registrationState,
        representativeId: "outro-rep",
        active: true,
      },
      false,
    );
    expect(input).not.toHaveProperty("representativeId");
  });
});

describe("cupom", () => {
  it("valida código e ID Yampi como string de dígitos positiva", () => {
    expect(isValidYampiId("123")).toBe(true);
    expect(isValidYampiId("9223372036854775807")).toBe(true);
    // Acima do BIGINT assinado e zeros à esquerda: o DTO do backend rejeita.
    expect(isValidYampiId("9223372036854775808")).toBe(false);
    expect(isValidYampiId("98765432109876543210")).toBe(false);
    expect(isValidYampiId("00123")).toBe(false);
    expect(isValidYampiId("0")).toBe(false);
    expect(isValidYampiId("-1")).toBe(false);
    expect(isValidYampiId("12.3")).toBe(false);
    expect(isValidYampiId("abc")).toBe(false);
  });

  it("exige profissional, código válido e ID", () => {
    const valid = {
      professionalId: "prof-1",
      code: "DRA-ANA_10",
      yampiPromocodeId: "456",
      active: true,
    };
    expect(couponCreateSchema.safeParse(valid).success).toBe(true);
    expect(couponCreateSchema.safeParse({ ...valid, professionalId: "" }).success).toBe(false);
    expect(couponCreateSchema.safeParse({ ...valid, code: "com espaço" }).success).toBe(false);
    // 3 a 40 caracteres, como no DTO e na Yampi.
    expect(couponCreateSchema.safeParse({ ...valid, code: "AB" }).success).toBe(false);
    expect(couponCreateSchema.safeParse({ ...valid, code: "A".repeat(41) }).success).toBe(false);
    expect(couponCreateSchema.safeParse({ ...valid, yampiPromocodeId: "" }).success).toBe(false);
  });
});

describe("troca de senha", () => {
  it("exige confirmação igual e senha diferente da atual", () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "antiga123",
        newPassword: "nova-senha-1",
        confirmPassword: "outra-coisa",
      }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "mesma-senha",
        newPassword: "mesma-senha",
        confirmPassword: "mesma-senha",
      }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "antiga123",
        newPassword: "nova-senha-1",
        confirmPassword: "nova-senha-1",
      }).success,
    ).toBe(true);
  });
});

describe("solicitações de amostra e bolsa", () => {
  it("valida amostra e recusa quantidade zero", () => {
    expect(sampleRequestSchema.safeParse({ productName: "BioFlovit", quantity: 3, notes: "" }).success).toBe(true);
    expect(sampleRequestSchema.safeParse({ productName: "BioFlovit", quantity: 0, notes: "" }).success).toBe(false);
  });

  it("converte valor em reais para centavos sem float", () => {
    expect(reaisToCents("1.500,00")).toBe(150000);
    expect(reaisToCents("1500.50")).toBe(150050);
    expect(reaisToCents("0,00")).toBe(0);
    expect(reaisToCents("abc")).toBeNull();
  });

  it("valida bolsa e monta o corpo com centavos", () => {
    const values = {
      eventName: "Congresso de Nutrição",
      eventDate: "2027-03-10",
      eventLocation: "São Paulo/SP",
      amountReais: "1.500,00",
      justification: "",
    };
    expect(congressRequestSchema.safeParse(values).success).toBe(true);
    expect(toCongressRequestInput(values).requestedAmountCents).toBe(150000);
    expect(congressRequestSchema.safeParse({ ...values, amountReais: "0,00" }).success).toBe(false);
  });
});
