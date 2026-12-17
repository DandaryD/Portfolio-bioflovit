/**
 * Tipos TypeScript do contrato da API REST do BioFlovit.
 *
 * Papel no sistema: descreve exatamente o que o backend envia/recebe para
 * o frontend compilar com segurança (queries, formulários e tabelas usam
 * estes tipos). Convenções do contrato:
 *  - dinheiro e IDs externos da Yampi são STRINGS (decimal/BigInt), nunca
 *    number, para não perder precisão — formatar com lib/format;
 *  - datas são ISO 8601 UTC; exibição em pt-BR é lib/format;
 *  - campos anuláveis representam ausência real (ex.: pedido sem cupom
 *    conhecido, profissional sem WhatsApp) e a UI trata cada caso;
 *  - sem dados do comprador (CPF/endereço/telefone não são persistidos).
 * Alterar o backend exige atualizar este arquivo no mesmo passo.
 */

/**
 * Tipos do contrato da API (docs/ARQUITETURA.md, seção 7).
 *
 * Dinheiro e IDs externos da Yampi são strings: nunca converter para
 * `number`, para não perder precisão. Datas são ISO 8601 UTC.
 */

// Papéis do sistema: administrador, representante e profissional de
// saúde. Cada um tem painel, rotas e escopo próprios (backend impõe).
export type Role = "ADMIN" | "REPRESENTATIVE" | "PROFESSIONAL";

// Categorias de profissional de saúde aceitas (médico, nutricionista,
// dentista, fisioterapeuta, psicólogo, enfermeiro, farmacêutico, outro).
export type ProfessionalType =
  | "PHYSICIAN"
  | "NUTRITIONIST"
  | "DENTIST"
  | "PHYSIOTHERAPIST"
  | "PSYCHOLOGIST"
  | "NURSE"
  | "PHARMACIST"
  | "OTHER";

// Tipo de registro no conselho (CRM/CRN/CRO/CREFITO/CRP/COREN/CRF/
// outro), independente do tipo profissional — sem CRM universal.
export type RegistrationType =
  | "CRM"
  | "CRN"
  | "CRO"
  | "CREFITO"
  | "CRP"
  | "COREN"
  | "CRF"
  | "OTHER";

// Usuário da sessão (login/refresh//auth/me). representativeId e
// professionalId ligam a conta ao perfil conforme o papel (null nos
// demais); o admin não tem nenhum dos dois.
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  representativeId: string | null;
  professionalId: string | null;
}

// Resposta de login e refresh: novo access token JWT (guardado só em
// memória) + usuário. O refresh token NÃO aparece aqui: vai em cookie
// HttpOnly, invisível ao JavaScript.
export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

// Envelope padrão das listas: página de itens + metadados de paginação
// (página atual, tamanho, total de itens e de páginas).
export interface Paginated<T> {
  data: T[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

// Representante como a API devolve: dados de contato, situação
// (active=false preserva histórico) e contagem de profissionais.
export interface Representative {
  id: string;
  userId: string;
  name: string;
  email: string;
  whatsapp: string | null;
  active: boolean;
  professionalsCount: number;
  createdAt: string;
  updatedAt: string;
}

// Cupom Yampi registrado no BioFlovit: código textual + yampiPromocodeId
// (string de dígitos). É o ID que atribui pedidos do webhook ao
// profissional; o código sozinho não basta.
export interface Coupon {
  id: string;
  professionalId: string;
  professionalName: string;
  code: string;
  yampiPromocodeId: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// Profissional de saúde: vínculo com representante, contato, tipo,
// registro (tipo+número+UF), situação e cupons já registrados.
export interface Professional {
  id: string;
  userId: string;
  representativeId: string;
  representativeName: string;
  name: string;
  email: string;
  whatsapp: string;
  specialty: string;
  professionalType: ProfessionalType;
  registrationType: RegistrationType;
  registrationNumber: string;
  registrationState: string;
  active: boolean;
  coupons: Coupon[];
  createdAt: string;
  updatedAt: string;
}

// Item de pedido da Yampi: título, SKU (pode faltar), quantidade e
// preço unitário como string decimal.
export interface OrderItem {
  id: string;
  title: string;
  sku: string | null;
  quantity: number;
  unitPrice: string;
}

/**
 * Pedido recebido por webhook da Yampi e atribuído pelo cupom.
 * statusAlias/statusName são o status na Yampi; couponCode/profissional/
 * representante são null quando o cupom ainda não é conhecido (pedido
 * "sem atribuição", visível ao admin). Valores são strings decimais;
 * paidAt null = ainda não pago. Sem dados do comprador, por minimização.
 */
export interface Order {
  id: string;
  yampiOrderId: string;
  yampiOrderNumber: string;
  statusAlias: string;
  statusName: string | null;
  couponCode: string | null;
  professionalId: string | null;
  professionalName: string | null;
  representativeId: string | null;
  representativeName: string | null;
  valueTotal: string;
  valueProducts: string;
  valueShipment: string;
  valueDiscount: string;
  paidAt: string | null;
  orderedAt: string;
  items: OrderItem[];
  createdAt: string;
  updatedAt: string;
}

/** Dashboard do admin: somente estas duas métricas, por definição do MVP. */
export interface AdminDashboard {
  professionalsCount: number;
  totalSold: string;
}

// Dashboard do representante: seus profissionais, pedidos pagos e total
// vendido (só do escopo dele, calculado pelo backend).
export interface RepresentativeDashboard {
  professionalsCount: number;
  paidOrdersCount: number;
  totalSold: string;
}

// Dashboard do profissional: pedidos pagos, total vendido com o cupom
// dele e a lista dos seus cupons (código/situação).
export interface ProfessionalDashboard {
  paidOrdersCount: number;
  totalSold: string;
  coupons: Coupon[];
}

// Solicitações do profissional: SAMPLE (amostra) e CONGRESS (bolsa).
export type ProfessionalRequestType = "SAMPLE" | "CONGRESS";
// Status da solicitação: PENDING -> APPROVED/REJECTED -> FULFILLED
// (concluída, só a partir de aprovada). Só o admin revisa.
export type ProfessionalRequestStatus =
  | "PENDING" | "APPROVED" | "REJECTED" | "FULFILLED";

/**
 * Solicitação completa como a API devolve. Campos de amostra (produto,
 * quantidade, observações) e de bolsa (evento, data, local, valor em
 * centavos, justificativa) coexistem anuláveis conforme o tipo.
 * professionalWhatsapp alimenta o botão WhatsApp do admin; reviewNote/
 * reviewedBy, reviewedAt registram a revisão (quem/quando/nota).
 */
export interface ProfessionalRequest {
  id: string;
  professionalId: string;
  professionalName: string;
  professionalWhatsapp: string | null;
  representativeId: string;
  representativeName: string;
  type: ProfessionalRequestType;
  status: ProfessionalRequestStatus;
  productName: string | null;
  quantity: number | null;
  notes: string | null;
  eventName: string | null;
  eventDate: string | null;
  eventLocation: string | null;
  requestedAmountCents: number | null;
  justification: string | null;
  reviewNote: string | null;
  reviewedById: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// Corpo de POST /requests: `type` decide quais campos fazem sentido;
// opcionais vazios são omitidos pelos conversores de lib/schemas.
export interface CreateRequestInput {
  type: ProfessionalRequestType;
  productName?: string;
  quantity?: number;
  notes?: string;
  eventName?: string;
  eventDate?: string;
  eventLocation?: string;
  requestedAmountCents?: number;
  justification?: string;
}

// Corpo de PATCH /requests/:id/review (só admin): novo status e nota de
// revisão opcional exibida ao profissional.
export interface ReviewRequestInput {
  status: ProfessionalRequestStatus;
  reviewNote?: string;
}

// Resposta de POST /yampi/coupons/resolve ("Buscar ID na Yampi"):
// código, ID externo e se o cupom está ativo lá.
export interface ResolvedCoupon {
  code: string;
  yampiPromocodeId: string;
  active: boolean;
}

/* ------------------------------------------------------------------ */
/* Corpos de requisição                                                */
/* ------------------------------------------------------------------ */

// Corpo de POST /representatives (admin): inclui a senha inicial;
// WhatsApp opcional omitido quando vazio.
export interface CreateRepresentativeInput {
  name: string;
  email: string;
  password: string;
  whatsapp?: string;
}

// Corpo de PATCH /representatives/:id: todos opcionais (atualização
// parcial), incluindo ativar/desativar via `active`.
export interface UpdateRepresentativeInput {
  name?: string;
  email?: string;
  whatsapp?: string;
  active?: boolean;
}

// Corpo de POST /professionals: dados + senha inicial, representativeId
// (obrigatório p/ admin, forçado/omitido p/ representante) e cupom
// inicial opcional (código + ID Yampi juntos).
export interface CreateProfessionalInput {
  name: string;
  email: string;
  password: string;
  whatsapp: string;
  specialty: string;
  professionalType: ProfessionalType;
  registrationType: RegistrationType;
  registrationNumber: string;
  registrationState: string;
  /** Obrigatório para admin; o representante é forçado pelo backend. */
  representativeId?: string;
  coupon?: { code: string; yampiPromocodeId: string };
}

// Corpo de PATCH /professionals/:id: parcial; representativeId só do
// admin (transferência) e `active` p/ desativar sem excluir.
export interface UpdateProfessionalInput {
  name?: string;
  email?: string;
  whatsapp?: string;
  specialty?: string;
  professionalType?: ProfessionalType;
  registrationType?: RegistrationType;
  registrationNumber?: string;
  registrationState?: string;
  /** Enviado somente pelo admin; representante não transfere profissional. */
  representativeId?: string;
  active?: boolean;
}

// Corpo de POST /coupons: profissional dono, código, ID Yampi e
// situação inicial opcional (padrão do backend quando omitida).
export interface CreateCouponInput {
  professionalId: string;
  code: string;
  yampiPromocodeId: string;
  active?: boolean;
}

// Corpo de PATCH /coupons/:id: parcial (código, ID, situação).
export interface UpdateCouponInput {
  code?: string;
  yampiPromocodeId?: string;
  active?: boolean;
}
