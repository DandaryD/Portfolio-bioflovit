"use client";

/**
 * Painel de cupons Yampi (admin e representante, no escopo de cada um).
 *
 * Papel no sistema: lista paginada com busca (debounce), filtro de
 * situação e de profissional; registra cupom já criado manualmente na
 * Yampi (código + ID, com "Buscar ID na Yampi"); edita código/ID/situação
 * e ativa/desativa sem excluir. Registrar ou corrigir um cupom também
 * atribui pedidos que chegaram antes do cadastro (backend), e a mensagem
 * de sucesso avisa isso. O escopo (todos ou só dos próprios profissionais)
 * é imposto pelo backend; aqui é só apresentação e formulário (Zod).
 */

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { useForm } from "react-hook-form";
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
  useCoupons,
  useCreateCoupon,
  useProfessionalOptions,
  useUpdateCoupon,
} from "@/features/queries";
import { PAGE_SIZE } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import {
  couponCreateSchema,
  couponEditSchema,
  toCreateCouponInput,
  type CouponCreateForm,
  type CouponEditForm,
} from "@/lib/schemas";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { Coupon, Professional } from "@/types/api";

/**
 * Cupons criados manualmente na Yampi e registrados aqui. O escopo (todos
 * ou somente os dos próprios profissionais) é do backend. Registrar ou
 * corrigir um cupom também atribui pedidos ainda sem atribuição.
 */
/**
 * Tela principal: estado de página/busca/filtros/diálogos, query da
 * lista e opções de profissional p/ filtro e formulário. Qualquer
 * mudança de filtro volta p/ a página 1. Desativar/ativar é PATCH só de
 * `active`, com confirmação textual; erro aparece no topo da lista.
 */
export function CouponsPanel() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState<ActiveFilter>("all");
  const [professionalId, setProfessionalId] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim());
  const toggle = useUpdateCoupon();
  const professionals = useProfessionalOptions();

  const query = useCoupons({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch || undefined,
    active: activeFilterValue(active),
    professionalId: professionalId || undefined,
  });

// Alterna ativo/inativo do cupom no BioFlovit (não mexe na Yampi: o
// cupom lá continua como está; aqui só afeta a atribuição/registro).
  const handleToggle = async (coupon: Coupon) => {
    setSuccess(null);
    try {
      await toggle.mutateAsync({ id: coupon.id, input: { active: !coupon.active } });
      setSuccess(
        coupon.active
          ? `Cupom ${coupon.code} desativado no BioFlovit.`
          : `Cupom ${coupon.code} reativado no BioFlovit.`,
      );
    } catch {
      // Erro exibido abaixo.
    }
  };

  return (
    <>
      <PageHeader
        title="Cupons Yampi"
        description="Crie o cupom manualmente na Yampi e registre-o aqui com o ID correspondente. É esse ID que atribui cada pedido ao profissional."
        action={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Registrar cupom
          </Button>
        }
      />

      <div className="mb-4 space-y-3">
        <SuccessMessage message={success} />
        {toggle.isError ? <ErrorState error={toggle.error} title="Não foi possível atualizar" /> : null}
        {professionals.isError ? (
          <ErrorState
            error={professionals.error}
            title="Não foi possível carregar os profissionais"
            onRetry={() => void professionals.refetch()}
          />
        ) : null}
      </div>

      <ListToolbar
        searchId="coupons-search"
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder="Código do cupom ou profissional"
        active={active}
        onActiveChange={(value) => {
          setActive(value);
          setPage(1);
        }}
      />
      <div className="mb-4 max-w-sm space-y-2">
        <Label htmlFor="coupons-professional">Profissional</Label>
        <NativeSelect
          id="coupons-professional"
          value={professionalId}
          onChange={(event) => {
            setProfessionalId(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Todos os profissionais</option>
          {(professionals.data?.data ?? []).map((professional) => (
            <option key={professional.id} value={professional.id}>
              {professional.name}
              {professional.active ? "" : " (inativo)"}
            </option>
          ))}
        </NativeSelect>
      </div>

      <Card>
        <CardContent className="p-0 sm:p-2">
          {query.isPending ? (
            <div className="p-4">
              <LoadingState label="Carregando cupons…" />
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            </div>
          ) : query.data.data.length === 0 ? (
            <EmptyState
              title="Nenhum cupom encontrado"
              description="Registre um cupom já criado na Yampi para começar a atribuir pedidos."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Profissional</TableHead>
                  <TableHead>ID na Yampi</TableHead>
                  <TableHead>Registrado em</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.data.map((coupon) => (
                  <TableRow key={coupon.id}>
                    <TableCell className="font-mono font-medium">{coupon.code}</TableCell>
                    <TableCell>{coupon.professionalName}</TableCell>
                    <TableCell className="font-mono">{coupon.yampiPromocodeId}</TableCell>
                    <TableCell>{formatDate(coupon.createdAt)}</TableCell>
                    <TableCell>
                      <Badge variant={coupon.active ? "success" : "muted"}>
                        {coupon.active ? "Ativo" : "Inativo"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setEditing(coupon)}>
                          <Pencil aria-hidden />
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={toggle.isPending}
                          onClick={() => void handleToggle(coupon)}
                        >
                          {coupon.active ? "Desativar" : "Ativar"}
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
          itemLabel="cupons"
        />
      ) : null}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar cupom Yampi</DialogTitle>
            <DialogDescription>
              O BioFlovit não cria cupons na Yampi. Informe o código já criado
              lá e o ID correspondente — ou busque o ID automaticamente.
            </DialogDescription>
          </DialogHeader>
          {creating ? (
            <CreateCouponForm
              professionals={professionals.data?.data ?? []}
              onCancel={() => setCreating(false)}
              onSaved={(code) => {
                setCreating(false);
                setSuccess(`Cupom ${code} registrado. Pedidos pendentes com esse cupom foram atribuídos.`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar cupom</DialogTitle>
            <DialogDescription>{editing?.professionalName}</DialogDescription>
          </DialogHeader>
          {editing ? (
            <EditCouponForm
              key={editing.id}
              coupon={editing}
              onCancel={() => setEditing(null)}
              onSaved={(code) => {
                setEditing(null);
                setSuccess(`Cupom ${code} atualizado.`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Formulário de registro: profissional dono, código, botão de buscar ID
// na Yampi (preenche código/ID validados) e ID manual como alternativa,
// + ativo inicial. onSaved devolve o código p/ a mensagem do painel.
function CreateCouponForm({
  professionals,
  onCancel,
  onSaved,
}: {
  professionals: Professional[];
  onCancel: () => void;
  onSaved: (code: string) => void;
}) {
  const create = useCreateCoupon();
  const form = useForm<CouponCreateForm>({
    resolver: zodResolver(couponCreateSchema),
    defaultValues: { professionalId: "", code: "", yampiPromocodeId: "", active: true },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await create.mutateAsync(toCreateCouponInput(values));
      onSaved(saved.code);
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError error={create.error} />
      <FormField id="coupon-professional" label="Profissional" error={errors.professionalId?.message}>
        <NativeSelect
          {...fieldA11y("coupon-professional", errors.professionalId?.message)}
          {...form.register("professionalId")}
        >
          <option value="">Selecione…</option>
          {professionals.map((professional) => (
            <option key={professional.id} value={professional.id}>
              {professional.name}
              {professional.active ? "" : " (inativo)"}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField id="coupon-code" label="Código do cupom" error={errors.code?.message}>
        <Input
          {...fieldA11y("coupon-code", errors.code?.message)}
          placeholder="EX.: DRAANA10"
          {...form.register("code")}
        />
      </FormField>
      <ResolveCouponButton
        code={form.watch("code")}
        onResolved={(coupon) => {
          form.setValue("code", coupon.code, { shouldValidate: true });
          form.setValue("yampiPromocodeId", coupon.yampiPromocodeId, {
            shouldValidate: true,
          });
        }}
      />
      <FormField
        id="coupon-yampi-id"
        label="ID do cupom na Yampi"
        error={errors.yampiPromocodeId?.message}
        hint="Número do cupom na Yampi. Pode ser digitado manualmente."
      >
        <Input
          {...fieldA11y("coupon-yampi-id", errors.yampiPromocodeId?.message, "hint")}
          inputMode="numeric"
          {...form.register("yampiPromocodeId")}
        />
      </FormField>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4" {...form.register("active")} />
        Cupom ativo
      </label>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? "Salvando…" : "Registrar cupom"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// Formulário de edição (código/ID/situação; dono não muda). Código é
// enviado em maiúsculas; corrigir o ID pode atribuir pedidos pendentes.
function EditCouponForm({
  coupon,
  onCancel,
  onSaved,
}: {
  coupon: Coupon;
  onCancel: () => void;
  onSaved: (code: string) => void;
}) {
  const update = useUpdateCoupon();
  const form = useForm<CouponEditForm>({
    resolver: zodResolver(couponEditSchema),
    defaultValues: {
      code: coupon.code,
      yampiPromocodeId: coupon.yampiPromocodeId,
      active: coupon.active,
    },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync({
        id: coupon.id,
        input: {
          code: values.code.toUpperCase(),
          yampiPromocodeId: values.yampiPromocodeId,
          active: values.active,
        },
      });
      onSaved(saved.code);
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError error={update.error} />
      <FormField id="coupon-edit-code" label="Código do cupom" error={errors.code?.message}>
        <Input {...fieldA11y("coupon-edit-code", errors.code?.message)} {...form.register("code")} />
      </FormField>
      <ResolveCouponButton
        code={form.watch("code")}
        onResolved={(resolved) => {
          form.setValue("code", resolved.code, { shouldValidate: true });
          form.setValue("yampiPromocodeId", resolved.yampiPromocodeId, {
            shouldValidate: true,
          });
        }}
      />
      <FormField
        id="coupon-edit-yampi-id"
        label="ID do cupom na Yampi"
        error={errors.yampiPromocodeId?.message}
      >
        <Input
          {...fieldA11y("coupon-edit-yampi-id", errors.yampiPromocodeId?.message)}
          inputMode="numeric"
          {...form.register("yampiPromocodeId")}
        />
      </FormField>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4" {...form.register("active")} />
        Cupom ativo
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
