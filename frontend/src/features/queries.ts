"use client";

/**
 * Hooks TanStack Query de todo o contrato da API (leitura e mutações).
 *
 * Papel no sistema: camada única entre os painéis e lib/api — cada hook
 * encapsula endpoint, queryKey de cache e invalidações pós-mutação, para
 * os componentes só cuidarem de tela/formulário. O escopo por papel
 * (admin vê tudo; representante, os seus; profissional, os dele) é
 * aplicado pelo BACKEND: aqui só vão filtros e o que voltou é exibido.
 * Invalidações são deliberadamente amplas onde há efeito colateral:
 * registrar/corrigir cupom (ou cadastrar profissional com cupom) pode
 * atribuir pedidos pendentes, então pedidos e dashboards também recarregam.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, buildQuery, fetchAllPages } from "@/lib/api";
import type {
  AdminDashboard,
  Coupon,
  CreateCouponInput,
  CreateProfessionalInput,
  CreateRequestInput,
  CreateRepresentativeInput,
  Order,
  Paginated,
  Professional,
  ProfessionalDashboard,
  ProfessionalRequest,
  ProfessionalRequestStatus,
  ProfessionalRequestType,
  ReviewRequestInput,
  Representative,
  RepresentativeDashboard,
  ResolvedCoupon,
  UpdateCouponInput,
  UpdateProfessionalInput,
  UpdateRepresentativeInput,
} from "@/types/api";

/**
 * Hooks TanStack Query de todo o contrato. O escopo por papel é aplicado
 * pelo backend; o frontend apenas envia filtros e exibe o que voltou.
 * Mutações invalidam as listas e dashboards que podem ter mudado — em
 * especial, registrar/corrigir cupom pode atribuir pedidos pendentes.
 */

// Filtros comuns das listas paginadas: página, tamanho, busca textual e
// situação (active omitido = todos).
export interface ListFilters {
  page: number;
  pageSize: number;
  search?: string;
  active?: boolean;
}

// Atalho interno: invalida caches pela chave-raiz (ex.: "orders"
// invalida todas as variações de filtro), forçando refetch das telas.
function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: string[]) => {
    for (const key of keys) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

/* Dashboards ------------------------------------------------------- */

// GET /admin/dashboard: só profissionais cadastrados + total vendido.
export function useAdminDashboard() {
  return useQuery({
    queryKey: ["dashboard", "admin"],
    queryFn: () => apiRequest<AdminDashboard>("/admin/dashboard"),
  });
}

// GET /representative/dashboard: métricas do escopo do representante.
export function useRepresentativeDashboard() {
  return useQuery({
    queryKey: ["dashboard", "representative"],
    queryFn: () =>
      apiRequest<RepresentativeDashboard>("/representative/dashboard"),
  });
}

// GET /professional/dashboard: vendas do cupom dele + seus cupons.
export function useProfessionalDashboard() {
  return useQuery({
    queryKey: ["dashboard", "professional"],
    queryFn: () => apiRequest<ProfessionalDashboard>("/professional/dashboard"),
  });
}

/* Representantes --------------------------------------------------- */

// GET /representatives paginado/filtrado (painel do admin).
export function useRepresentatives(filters: ListFilters) {
  return useQuery({
    queryKey: ["representatives", filters],
    queryFn: () =>
      apiRequest<Paginated<Representative>>(
        `/representatives${buildQuery({ ...filters })}`,
      ),
  });
}

/** Opções de seleção (admin). Inclui inativos para não quebrar edições. */
// Todas as páginas de representantes p/ selects (inclui inativos p/ não
// quebrar edição de quem já está vinculado). `enabled` evita chamada
// desnecessária p/ quem não é admin.
export function useRepresentativeOptions(enabled = true) {
  return useQuery({
    queryKey: ["representatives", "options"],
    queryFn: () => fetchAllPages<Representative>("/representatives"),
    enabled,
  });
}

// GET /representatives/:id; id null desliga a query (perfil sem vínculo).
export function useRepresentative(id: string | null) {
  return useQuery({
    queryKey: ["representative", id],
    queryFn: () => apiRequest<Representative>(`/representatives/${id}`),
    enabled: id !== null,
  });
}

// POST /representatives; sucesso recarrega a lista de representantes.
export function useCreateRepresentative() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateRepresentativeInput) =>
      apiRequest<Representative>("/representatives", { method: "POST", body: input }),
    onSuccess: () => invalidate("representatives"),
  });
}

// PATCH /representatives/:id (editar/ativar/desativar). Invalida também
// profissionais, pois o nome do representante aparece nas listas deles.
export function useUpdateRepresentative() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateRepresentativeInput }) =>
      apiRequest<Representative>(`/representatives/${id}`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: () => invalidate("representatives", "representative", "professionals"),
  });
}

// PATCH /representative/profile: o próprio representante edita nome e
// WhatsApp (e-mail não).
export function useUpdateRepresentativeProfile() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { name?: string; whatsapp?: string }) =>
      apiRequest<Representative>("/representative/profile", {
        method: "PATCH",
        body: input,
      }),
    onSuccess: () => invalidate("representative", "representatives"),
  });
}

/* Profissionais ---------------------------------------------------- */

// Filtros de profissionais: os comuns + representante (só admin usa).
export interface ProfessionalFilters extends ListFilters {
  representativeId?: string;
}

// GET /professionals paginado; backend restringe ao escopo do papel.
export function useProfessionals(filters: ProfessionalFilters) {
  return useQuery({
    queryKey: ["professionals", filters],
    queryFn: () =>
      apiRequest<Paginated<Professional>>(
        `/professionals${buildQuery({ ...filters })}`,
      ),
  });
}

// Todas as páginas de profissionais p/ selects (cupons/pedidos).
export function useProfessionalOptions(enabled = true) {
  return useQuery({
    queryKey: ["professionals", "options"],
    queryFn: () => fetchAllPages<Professional>("/professionals"),
    enabled,
  });
}

// GET /professionals/:id; id null desliga (perfil sem vínculo).
export function useProfessional(id: string | null) {
  return useQuery({
    queryKey: ["professional", id],
    queryFn: () => apiRequest<Professional>(`/professionals/${id}`),
    enabled: id !== null,
  });
}

// POST /professionals. Invalidação ampla: novo profissional afeta
// contagens, e o cupom inicial pode atribuir pedidos pendentes.
export function useCreateProfessional() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateProfessionalInput) =>
      apiRequest<Professional>("/professionals", { method: "POST", body: input }),
    // Cupom inicial pode atribuir pedidos que chegaram antes do cadastro.
    onSuccess: () =>
      invalidate("professionals", "representatives", "coupons", "orders", "dashboard"),
  });
}

// PATCH /professionals/:id (editar/transferir/desativar); recarrega
// listas, detalhe, representantes e dashboards afetados.
export function useUpdateProfessional() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProfessionalInput }) =>
      apiRequest<Professional>(`/professionals/${id}`, { method: "PATCH", body: input }),
    onSuccess: () =>
      invalidate("professionals", "professional", "representatives", "dashboard"),
  });
}

// PATCH /professional/profile: nome/WhatsApp/especialidade do próprio
// profissional.
export function useUpdateProfessionalProfile() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { name?: string; whatsapp?: string; specialty?: string }) =>
      apiRequest<Professional>("/professional/profile", {
        method: "PATCH",
        body: input,
      }),
    onSuccess: () => invalidate("professional", "professionals"),
  });
}

/* Cupons e Yampi --------------------------------------------------- */

// Filtros de cupons: comuns + profissional dono.
export interface CouponFilters extends ListFilters {
  professionalId?: string;
}

// GET /coupons paginado, no escopo do papel (backend decide).
export function useCoupons(filters: CouponFilters) {
  return useQuery({
    queryKey: ["coupons", filters],
    queryFn: () =>
      apiRequest<Paginated<Coupon>>(`/coupons${buildQuery({ ...filters })}`),
  });
}

// POST /coupons: registra cupom já criado na Yampi. Pode atribuir
// pedidos pendentes -> invalida cupons, profissionais, pedidos, dashboard.
export function useCreateCoupon() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateCouponInput) =>
      apiRequest<Coupon>("/coupons", { method: "POST", body: input }),
    onSuccess: () => invalidate("coupons", "professionals", "orders", "dashboard"),
  });
}

// PATCH /coupons/:id (corrigir código/ID, ativar/desativar), com as
// mesmas invalidações da criação pelo mesmo motivo.
export function useUpdateCoupon() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCouponInput }) =>
      apiRequest<Coupon>(`/coupons/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => invalidate("coupons", "professionals", "orders", "dashboard"),
  });
}

/** Descobre o ID de um cupom já criado manualmente na Yampi. */
export function useResolveCoupon() {
  return useMutation({
    mutationFn: (code: string) =>
      apiRequest<ResolvedCoupon>("/yampi/coupons/resolve", {
        method: "POST",
        body: { code },
      }),
  });
}

/* Pedidos ---------------------------------------------------------- */

export interface OrderFilters {
  page: number;
  pageSize: number;
  search?: string;
  status?: string;
  professionalId?: string;
  representativeId?: string;
  paidOnly?: boolean;
  dateFrom?: string;
  dateTo?: string;
}

// GET /orders paginado/filtrado; escopo por papel é do backend.
export function useOrders(filters: OrderFilters) {
  return useQuery({
    queryKey: ["orders", filters],
    queryFn: () =>
      apiRequest<Paginated<Order>>(`/orders${buildQuery({ ...filters })}`),
  });
}

// GET /orders/:id p/ a tela de detalhe (sem dados do comprador).
export function useOrder(id: string) {
  return useQuery({
    queryKey: ["order", id],
    queryFn: () => apiRequest<Order>(`/orders/${id}`),
  });
}

/* Senha ------------------------------------------------------------ */

// PATCH /auth/password. O backend revoga os refresh tokens; quem chama
// encerra a sessão local e volta ao login (ver profile.tsx).
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      apiRequest<void>("/auth/password", { method: "PATCH", body: input }),
  });
}

/* Solicitações ----------------------------------------------------- */
/* Profissional cria e vê as próprias; só o admin lista tudo e revisa.  */
/* Representante não tem acesso (backend responde 403).                 */

// Filtros de solicitações: página/tamanho/busca/tipo/status. Admin usa
// tipo/status; profissional lista só as próprias (escopo do backend).
export interface RequestFilters {
  page: number;
  pageSize: number;
  search?: string;
  type?: ProfessionalRequestType;
  status?: ProfessionalRequestStatus;
}

// GET /requests. Representante não tem acesso: backend responde 403 e
// nem existe tela p/ ele.
export function useRequests(filters: RequestFilters) {
  return useQuery({
    queryKey: ["requests", filters],
    queryFn: () =>
      apiRequest<Paginated<ProfessionalRequest>>(
        `/requests${buildQuery({ ...filters })}`,
      ),
  });
}

// POST /requests (profissional cria amostra ou bolsa); recarrega a lista.
export function useCreateRequest() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateRequestInput) =>
      apiRequest<ProfessionalRequest>("/requests", { method: "POST", body: input }),
    onSuccess: () => invalidate("requests"),
  });
}

// PATCH /requests/:id/review (SÓ admin): aprovar/recusar/concluir com
// nota opcional; recarrega a lista de solicitações.
export function useReviewRequest() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReviewRequestInput }) =>
      apiRequest<ProfessionalRequest>(`/requests/${id}/review`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: () => invalidate("requests"),
  });
}
