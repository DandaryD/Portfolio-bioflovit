"use client";

/**
 * Painel de profissionais de saúde (admin e representante).
 *
 * Papel no sistema: lista paginada com busca (nome/e-mail/registro/
 * especialidade, com debounce), filtro de situação e — só p/ o admin —
 * filtro/seleção de representante; cadastro e edição em diálogo e
 * ativar/desativar sem excluir (histórico de cupons/pedidos preservado).
 * Regras refletidas na tela: sem CRM universal (tipo profissional, tipo
 * de registro, número e UF independentes); representante cadastra já
 * vinculado a si e não transfere profissional (backend força/impede);
 * cupom Yampi inicial é opcional, mas código e ID andam juntos, com
 * "Buscar ID na Yampi". Validação por schemas Zod; escopo pelo backend.
 */

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import {
  useForm,
  type FieldErrors,
  type Path,
  type UseFormRegister,
} from "react-hook-form";
import { FormField, fieldA11y } from "@/components/form-field";
import {
  ListToolbar,
  activeFilterValue,
  type ActiveFilter,
} from "@/components/list-toolbar";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import {
  EmptyState,
  ErrorState,
  FormError,
  LoadingState,
  SuccessMessage,
} from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ResolveCouponButton } from "@/features/coupons/resolve-coupon";
import {
  useCreateProfessional,
  useProfessionals,
  useRepresentativeOptions,
  useUpdateProfessional,
} from "@/features/queries";
import {
  BRAZILIAN_STATES,
  PAGE_SIZE,
  PROFESSIONAL_TYPES,
  REGISTRATION_TYPES,
  formatRegistration,
  professionalTypeLabel,
  type BrazilianState,
} from "@/lib/constants";
import {
  professionalCreateSchema,
  professionalEditSchema,
  toCreateProfessionalInput,
  toUpdateProfessionalInput,
  type ProfessionalCreateForm,
  type ProfessionalEditForm,
} from "@/lib/schemas";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type {
  Professional,
  ProfessionalType,
  RegistrationType,
  Representative,
} from "@/types/api";

/**
 * Profissionais do admin (todos, escolhendo o representante) e do
 * representante (somente os próprios, vínculo forçado pelo backend).
 * Sem CRM universal: tipo profissional, tipo de registro, número e UF.
 */
/**
 * Entrada: isAdmin decide título, coluna/filtro de representante e se o
 * formulário pede o representante. Estado: página/busca/filtros/diálogos
 * e mensagem de sucesso; mudar filtro volta à página 1. A tabela mostra
 * contato, registro formatado, cupons (selos) e situação.
 */
export function ProfessionalsPanel({ isAdmin }: { isAdmin: boolean }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState<ActiveFilter>("all");
  const [representativeId, setRepresentativeId] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Professional | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim());
  const toggle = useUpdateProfessional();
  const representatives = useRepresentativeOptions(isAdmin);

  const query = useProfessionals({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch || undefined,
    active: activeFilterValue(active),
    representativeId: isAdmin && representativeId ? representativeId : undefined,
  });

// Ativa/desativa o profissional via PATCH só de `active`; desativar não
// apaga cupons nem pedidos já atribuídos.
  const handleToggle = async (professional: Professional) => {
    setSuccess(null);
    try {
      await toggle.mutateAsync({
        id: professional.id,
        input: { active: !professional.active },
      });
      setSuccess(
        professional.active
          ? `${professional.name} foi desativado(a). O histórico foi preservado.`
          : `${professional.name} foi reativado(a).`,
      );
    } catch {
      // Erro exibido abaixo.
    }
  };

  return (
    <>
      <PageHeader
        title={isAdmin ? "Profissionais de saúde" : "Meus profissionais"}
        description={
          isAdmin
            ? "Médicos, nutricionistas e demais profissionais de saúde, cada um vinculado a um representante."
            : "Profissionais vinculados a você. Novos cadastros já nascem com o seu vínculo."
        }
        action={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Novo profissional
          </Button>
        }
      />

      <div className="mb-4 space-y-3">
        <SuccessMessage message={success} />
        {toggle.isError ? <ErrorState error={toggle.error} title="Não foi possível atualizar" /> : null}
        {isAdmin && representatives.isError ? (
          <ErrorState
            error={representatives.error}
            title="Não foi possível carregar os representantes"
            onRetry={() => void representatives.refetch()}
          />
        ) : null}
      </div>

      <ListToolbar
        searchId="professionals-search"
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder="Nome, e-mail, registro ou especialidade"
        active={active}
        onActiveChange={(value) => {
          setActive(value);
          setPage(1);
        }}
      />
      {isAdmin ? (
        <div className="mb-4 max-w-sm space-y-2">
          <Label htmlFor="professionals-representative">Representante</Label>
          <NativeSelect
            id="professionals-representative"
            value={representativeId}
            onChange={(event) => {
              setRepresentativeId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos os representantes</option>
            {(representatives.data?.data ?? []).map((rep) => (
              <option key={rep.id} value={rep.id}>
                {rep.name}
                {rep.active ? "" : " (inativo)"}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      <Card>
        <CardContent className="p-0 sm:p-2">
          {query.isPending ? (
            <div className="p-4">
              <LoadingState label="Carregando profissionais…" />
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            </div>
          ) : query.data.data.length === 0 ? (
            <EmptyState
              title="Nenhum profissional encontrado"
              description="Ajuste os filtros ou cadastre um profissional de saúde."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Profissional</TableHead>
                  <TableHead>Registro</TableHead>
                  {isAdmin ? <TableHead>Representante</TableHead> : null}
                  <TableHead>Cupons</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.data.map((professional) => (
                  <TableRow key={professional.id}>
                    <TableCell>
                      <span className="block font-medium">{professional.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {professional.email} · {professional.whatsapp}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="block">
                        {formatRegistration(
                          professional.registrationType,
                          professional.registrationNumber,
                          professional.registrationState,
                        )}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {professionalTypeLabel(professional.professionalType)} ·{" "}
                        {professional.specialty}
                      </span>
                    </TableCell>
                    {isAdmin ? <TableCell>{professional.representativeName}</TableCell> : null}
                    <TableCell>
                      {professional.coupons.length === 0 ? (
                        <span className="text-muted-foreground">Sem cupom</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {professional.coupons.map((coupon) => (
                            <Badge
                              key={coupon.id}
                              variant={coupon.active ? "secondary" : "muted"}
                            >
                              {coupon.code}
                              {coupon.active ? "" : " (inativo)"}
                            </Badge>
                          ))}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={professional.active ? "success" : "muted"}>
                        {professional.active ? "Ativo" : "Inativo"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditing(professional)}
                        >
                          <Pencil aria-hidden />
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={toggle.isPending}
                          onClick={() => void handleToggle(professional)}
                        >
                          {professional.active ? "Desativar" : "Ativar"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {query.data ? (
        <Pagination
          page={query.data.meta.page}
          totalPages={query.data.meta.totalPages}
          total={query.data.meta.total}
          onPageChange={setPage}
          itemLabel="profissionais"
        />
      ) : null}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Novo profissional de saúde</DialogTitle>
            <DialogDescription>
              {isAdmin
                ? "Escolha o representante responsável. O cupom Yampi inicial é opcional."
                : "O profissional será vinculado a você. O cupom Yampi inicial é opcional."}
            </DialogDescription>
          </DialogHeader>
          {creating ? (
            <CreateProfessionalForm
              isAdmin={isAdmin}
              representatives={representatives.data?.data ?? []}
              onCancel={() => setCreating(false)}
              onSaved={(name) => {
                setCreating(false);
                setSuccess(`Profissional ${name} cadastrado(a).`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Editar profissional</DialogTitle>
            <DialogDescription>{editing?.name}</DialogDescription>
          </DialogHeader>
          {editing ? (
            <EditProfessionalForm
              key={editing.id}
              professional={editing}
              isAdmin={isAdmin}
              representatives={representatives.data?.data ?? []}
              onCancel={() => setEditing(null)}
              onSaved={(name) => {
                setEditing(null);
                setSuccess(`Profissional ${name} atualizado(a).`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Valores-base compartilhados pelos formulários de criação e edição,
// p/ o bloco de campos ser um só e tipado (genérico abaixo).
interface ProfessionalBaseValues {
  name: string;
  email: string;
  whatsapp: string;
  specialty: string;
  professionalType: ProfessionalType;
  registrationType: RegistrationType;
  registrationNumber: string;
  registrationState: BrazilianState;
  representativeId: string;
}

/**
 * Campos comuns criação/edição (nome, e-mail, WhatsApp, especialidade,
 * tipo profissional, representante — só admin —, tipo/número/UF do
 * registro). `prefix` gera ids únicos por formulário (acessibilidade);
 * register/errors vêm do react-hook-form de quem chama.
 */
function ProfessionalFields<T extends ProfessionalBaseValues>({
  prefix,
  register,
  errors,
  isAdmin,
  representatives,
}: {
  prefix: string;
  register: UseFormRegister<T>;
  errors: FieldErrors<T>;
  isAdmin: boolean;
  representatives: Representative[];
}) {
  const path = (name: keyof ProfessionalBaseValues) => name as Path<T>;
  const message = (name: keyof ProfessionalBaseValues) =>
    errors[name]?.message as string | undefined;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField id={`${prefix}-name`} label="Nome completo" error={message("name")}>
        <Input {...fieldA11y(`${prefix}-name`, message("name"))} {...register(path("name"))} />
      </FormField>
      <FormField id={`${prefix}-email`} label="E-mail" error={message("email")}>
        <Input
          {...fieldA11y(`${prefix}-email`, message("email"))}
          type="email"
          {...register(path("email"))}
        />
      </FormField>
      <FormField
        id={`${prefix}-whatsapp`}
        label="WhatsApp"
        error={message("whatsapp")}
        hint="Com DDD, ex.: (11) 99999-9999."
      >
        <Input
          {...fieldA11y(`${prefix}-whatsapp`, message("whatsapp"), "hint")}
          type="tel"
          {...register(path("whatsapp"))}
        />
      </FormField>
      <FormField id={`${prefix}-specialty`} label="Especialidade" error={message("specialty")}>
        <Input
          {...fieldA11y(`${prefix}-specialty`, message("specialty"))}
          {...register(path("specialty"))}
        />
      </FormField>
      <FormField
        id={`${prefix}-type`}
        label="Tipo profissional"
        error={message("professionalType")}
      >
        <NativeSelect
          {...fieldA11y(`${prefix}-type`, message("professionalType"))}
          {...register(path("professionalType"))}
        >
          <option value="">Selecione…</option>
          {PROFESSIONAL_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      {isAdmin ? (
        <FormField
          id={`${prefix}-representative`}
          label="Representante"
          error={message("representativeId")}
        >
          <NativeSelect
            {...fieldA11y(`${prefix}-representative`, message("representativeId"))}
            {...register(path("representativeId"))}
          >
            <option value="">Selecione…</option>
            {representatives.map((rep) => (
              <option key={rep.id} value={rep.id}>
                {rep.name}
                {rep.active ? "" : " (inativo)"}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      ) : null}
      <FormField
        id={`${prefix}-registration-type`}
        label="Tipo de registro"
        error={message("registrationType")}
        hint="CRM, CRN, CRO… conforme a profissão."
      >
        <NativeSelect
          {...fieldA11y(`${prefix}-registration-type`, message("registrationType"), "hint")}
          {...register(path("registrationType"))}
        >
          <option value="">Selecione…</option>
          {REGISTRATION_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <FormField
          id={`${prefix}-registration-number`}
          label="Número do registro"
          error={message("registrationNumber")}
        >
          <Input
            {...fieldA11y(`${prefix}-registration-number`, message("registrationNumber"))}
            {...register(path("registrationNumber"))}
          />
        </FormField>
        <FormField id={`${prefix}-state`} label="UF" error={message("registrationState")}>
          <NativeSelect
            {...fieldA11y(`${prefix}-state`, message("registrationState"))}
            {...register(path("registrationState"))}
          >
            <option value="">UF</option>
            {BRAZILIAN_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>
    </div>
  );
}

// Cadastro: campos-base + senha inicial + cupom Yampi inicial opcional
// (código/ID com busca na Yampi). O schema exige representante só p/
// admin; o conversor omite representativeId p/ representante.
function CreateProfessionalForm({
  isAdmin,
  representatives,
  onCancel,
  onSaved,
}: {
  isAdmin: boolean;
  representatives: Representative[];
  onCancel: () => void;
  onSaved: (name: string) => void;
}) {
  const create = useCreateProfessional();
  const form = useForm<ProfessionalCreateForm>({
    resolver: zodResolver(professionalCreateSchema(isAdmin)),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      whatsapp: "",
      specialty: "",
      professionalType: "" as ProfessionalType,
      registrationType: "" as RegistrationType,
      registrationNumber: "",
      registrationState: "" as BrazilianState,
      representativeId: "",
      couponCode: "",
      couponYampiPromocodeId: "",
    },
  });
  const { errors } = form.formState;
  const couponCode = form.watch("couponCode");

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await create.mutateAsync(toCreateProfessionalInput(values, isAdmin));
      onSaved(saved.name);
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError error={create.error} />
      <ProfessionalFields
        prefix="prof"
        register={form.register}
        errors={errors}
        isAdmin={isAdmin}
        representatives={representatives}
      />
      <FormField id="prof-password" label="Senha inicial" error={errors.password?.message}>
        <Input
          {...fieldA11y("prof-password", errors.password?.message)}
          type="password"
          autoComplete="new-password"
          {...form.register("password")}
        />
      </FormField>

      <fieldset className="space-y-4 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Cupom Yampi inicial (opcional)</legend>
        <p className="text-sm text-muted-foreground">
          O cupom é criado manualmente na Yampi; aqui ele é apenas registrado
          para atribuir os pedidos a este profissional.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="prof-coupon-code" label="Código do cupom" error={errors.couponCode?.message}>
            <Input
              {...fieldA11y("prof-coupon-code", errors.couponCode?.message)}
              placeholder="EX.: DRAANA10"
              {...form.register("couponCode")}
            />
          </FormField>
          <FormField
            id="prof-coupon-id"
            label="ID do cupom na Yampi"
            error={errors.couponYampiPromocodeId?.message}
          >
            <Input
              {...fieldA11y("prof-coupon-id", errors.couponYampiPromocodeId?.message)}
              inputMode="numeric"
              {...form.register("couponYampiPromocodeId")}
            />
          </FormField>
        </div>
        <ResolveCouponButton
          code={couponCode}
          onResolved={(coupon) => {
            form.setValue("couponCode", coupon.code, { shouldValidate: true });
            form.setValue("couponYampiPromocodeId", coupon.yampiPromocodeId, {
              shouldValidate: true,
            });
          }}
        />
      </fieldset>

      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? "Salvando…" : "Cadastrar"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// Edição: campos-base pré-preenchidos + ativo/inativo, sem senha e sem
// cupom. Só o admin envia representativeId (transferência).
function EditProfessionalForm({
  professional,
  isAdmin,
  representatives,
  onCancel,
  onSaved,
}: {
  professional: Professional;
  isAdmin: boolean;
  representatives: Representative[];
  onCancel: () => void;
  onSaved: (name: string) => void;
}) {
  const update = useUpdateProfessional();
  const form = useForm<ProfessionalEditForm>({
    resolver: zodResolver(professionalEditSchema(isAdmin)),
    defaultValues: {
      name: professional.name,
      email: professional.email,
      whatsapp: professional.whatsapp,
      specialty: professional.specialty,
      professionalType: professional.professionalType,
      registrationType: professional.registrationType,
      registrationNumber: professional.registrationNumber,
      registrationState: professional.registrationState as BrazilianState,
      representativeId: professional.representativeId,
      active: professional.active,
    },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync({
        id: professional.id,
        input: toUpdateProfessionalInput(values, isAdmin),
      });
      onSaved(saved.name);
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError error={update.error} />
      <ProfessionalFields
        prefix="prof-edit"
        register={form.register}
        errors={errors}
        isAdmin={isAdmin}
        representatives={representatives}
      />
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4" {...form.register("active")} />
        Profissional ativo
      </label>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? "Salvando…" : "Salvar alterações"}
        </Button>
      </DialogFooter>
    </form>
  );
}
