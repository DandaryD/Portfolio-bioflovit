"use client";

/**
 * Painel de representantes (somente admin).
 *
 * Papel no sistema: lista paginada com busca (nome/e-mail, debounce) e
 * filtro de situação; cadastro com senha inicial, edição e
 * ativar/desativar. Não há exclusão: desativar preserva profissionais,
 * cupons e pedidos vinculados. A contagem de profissionais por
 * representante vem da API. Formulários com react-hook-form + Zod;
 * WhatsApp é opcional aqui (obrigatório só p/ profissional).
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useCreateRepresentative,
  useRepresentatives,
  useUpdateRepresentative,
} from "@/features/queries";
import { PAGE_SIZE } from "@/lib/constants";
import { formatInteger } from "@/lib/format";
import {
  representativeCreateSchema,
  representativeEditSchema,
  toCreateRepresentativeInput,
  type RepresentativeCreateForm,
  type RepresentativeEditForm,
} from "@/lib/schemas";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { Representative } from "@/types/api";

// Tela principal: estado de página/busca/filtro/diálogos/sucesso, query
// da lista e tabela (contato, nº de profissionais, situação, ações).
// Mudar filtro volta à página 1.
export function RepresentativesPanel() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState<ActiveFilter>("all");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Representative | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim());
  const toggle = useUpdateRepresentative();

  const query = useRepresentatives({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch || undefined,
    active: activeFilterValue(active),
  });

// Ativa/desativa o representante via PATCH só de `active`, avisando que
// o histórico foi preservado ao desativar.
  const handleToggle = async (representative: Representative) => {
    setSuccess(null);
    try {
      await toggle.mutateAsync({
        id: representative.id,
        input: { active: !representative.active },
      });
      setSuccess(
        representative.active
          ? `${representative.name} foi desativado(a). O histórico foi preservado.`
          : `${representative.name} foi reativado(a).`,
      );
    } catch {
      // Erro exibido abaixo.
    }
  };

  return (
    <>
      <PageHeader
        title="Representantes"
        description="Cadastre e gerencie os representantes. Não há exclusão: desativar preserva profissionais, cupons e pedidos."
        action={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Novo representante
          </Button>
        }
      />

      <div className="mb-4 space-y-3">
        <SuccessMessage message={success} />
        {toggle.isError ? <ErrorState error={toggle.error} title="Não foi possível atualizar" /> : null}
      </div>

      <ListToolbar
        searchId="representatives-search"
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder="Nome ou e-mail"
        active={active}
        onActiveChange={(value) => {
          setActive(value);
          setPage(1);
        }}
      />

      <Card>
        <CardContent className="p-0 sm:p-2">
          {query.isPending ? (
            <div className="p-4">
              <LoadingState label="Carregando representantes…" />
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            </div>
          ) : query.data.data.length === 0 ? (
            <EmptyState
              title="Nenhum representante encontrado"
              description="Ajuste a busca ou cadastre o primeiro representante."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Contato</TableHead>
                  <TableHead className="text-right">Profissionais</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.data.map((representative) => (
                  <TableRow key={representative.id}>
                    <TableCell className="font-medium">{representative.name}</TableCell>
                    <TableCell>
                      <span className="block">{representative.email}</span>
                      <span className="block text-xs text-muted-foreground">
                        {representative.whatsapp ?? "WhatsApp não informado"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      {formatInteger(representative.professionalsCount)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={representative.active ? "success" : "muted"}>
                        {representative.active ? "Ativo" : "Inativo"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditing(representative)}
                        >
                          <Pencil aria-hidden />
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={toggle.isPending}
                          onClick={() => void handleToggle(representative)}
                        >
                          {representative.active ? "Desativar" : "Ativar"}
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
          itemLabel="representantes"
        />
      ) : null}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo representante</DialogTitle>
            <DialogDescription>
              A senha inicial é definida aqui e pode ser trocada pelo próprio
              representante depois do primeiro acesso.
            </DialogDescription>
          </DialogHeader>
          {creating ? (
            <CreateRepresentativeForm
              onCancel={() => setCreating(false)}
              onSaved={(name) => {
                setCreating(false);
                setSuccess(`Representante ${name} cadastrado(a).`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar representante</DialogTitle>
            <DialogDescription>{editing?.name}</DialogDescription>
          </DialogHeader>
          {editing ? (
            <EditRepresentativeForm
              key={editing.id}
              representative={editing}
              onCancel={() => setEditing(null)}
              onSaved={(name) => {
                setEditing(null);
                setSuccess(`Representante ${name} atualizado(a).`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Cadastro: nome, e-mail, WhatsApp opcional e senha inicial (trocável
// pelo próprio representante após o primeiro acesso).
function CreateRepresentativeForm({
  onCancel,
  onSaved,
}: {
  onCancel: () => void;
  onSaved: (name: string) => void;
}) {
  const create = useCreateRepresentative();
  const form = useForm<RepresentativeCreateForm>({
    resolver: zodResolver(representativeCreateSchema),
    defaultValues: { name: "", email: "", password: "", whatsapp: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await create.mutateAsync(toCreateRepresentativeInput(values));
      onSaved(saved.name);
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError error={create.error} />
      <FormField id="rep-name" label="Nome completo" error={errors.name?.message}>
        <Input
          {...fieldA11y("rep-name", errors.name?.message)}
          autoComplete="name"
          {...form.register("name")}
        />
      </FormField>
      <FormField id="rep-email" label="E-mail" error={errors.email?.message}>
        <Input
          {...fieldA11y("rep-email", errors.email?.message)}
          type="email"
          autoComplete="email"
          {...form.register("email")}
        />
      </FormField>
      <FormField
        id="rep-whatsapp"
        label="WhatsApp (opcional)"
        error={errors.whatsapp?.message}
        hint="Com DDD, ex.: (11) 99999-9999."
      >
        <Input
          {...fieldA11y("rep-whatsapp", errors.whatsapp?.message, "hint")}
          type="tel"
          autoComplete="tel"
          {...form.register("whatsapp")}
        />
      </FormField>
      <FormField id="rep-password" label="Senha inicial" error={errors.password?.message}>
        <Input
          {...fieldA11y("rep-password", errors.password?.message)}
          type="password"
          autoComplete="new-password"
          {...form.register("password")}
        />
      </FormField>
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

// Edição: nome/e-mail/WhatsApp/ativo, sem senha. WhatsApp vazio é
// omitido do PATCH (não apaga via string vazia).
function EditRepresentativeForm({
  representative,
  onCancel,
  onSaved,
}: {
  representative: Representative;
  onCancel: () => void;
  onSaved: (name: string) => void;
}) {
  const update = useUpdateRepresentative();
  const form = useForm<RepresentativeEditForm>({
    resolver: zodResolver(representativeEditSchema),
    defaultValues: {
      name: representative.name,
      email: representative.email,
      whatsapp: representative.whatsapp ?? "",
      active: representative.active,
    },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync({
        id: representative.id,
        input: {
          name: values.name,
          email: values.email,
          ...(values.whatsapp ? { whatsapp: values.whatsapp } : {}),
          active: values.active,
        },
      });
      onSaved(saved.name);
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError error={update.error} />
      <FormField id="rep-edit-name" label="Nome completo" error={errors.name?.message}>
        <Input {...fieldA11y("rep-edit-name", errors.name?.message)} {...form.register("name")} />
      </FormField>
      <FormField id="rep-edit-email" label="E-mail" error={errors.email?.message}>
        <Input
          {...fieldA11y("rep-edit-email", errors.email?.message)}
          type="email"
          {...form.register("email")}
        />
      </FormField>
      <FormField id="rep-edit-whatsapp" label="WhatsApp (opcional)" error={errors.whatsapp?.message}>
        <Input
          {...fieldA11y("rep-edit-whatsapp", errors.whatsapp?.message)}
          type="tel"
          {...form.register("whatsapp")}
        />
      </FormField>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4" {...form.register("active")} />
        Representante ativo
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
