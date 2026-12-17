"use client";

/**
 * Telas de conta/perfil dos três papéis + troca de senha.
 *
 * Papel no sistema: cada usuário edita apenas o que é dele — admin só vê
 * os dados da conta; representante edita nome/WhatsApp; profissional
 * edita nome/WhatsApp/especialidade (registro, e-mail e vínculo mudam só
 * via representante/admin, e a tela diz isso). Formulários usam
 * react-hook-form + schemas Zod (lib/schemas); ao salvar, reloadUser
 * atualiza o cabeçalho. A troca de senha encerra todas as sessões
 * (backend revoga refresh), então a UI limpa a sessão e volta ao login.
 */

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { FormField, fieldA11y } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import {
  ErrorState,
  FormError,
  LoadingState,
  SuccessMessage,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-context";
import {
  useChangePassword,
  useProfessional,
  useRepresentative,
  useUpdateProfessionalProfile,
  useUpdateRepresentativeProfile,
} from "@/features/queries";
import { formatRegistration, professionalTypeLabel } from "@/lib/constants";
import {
  changePasswordSchema,
  professionalProfileSchema,
  representativeProfileSchema,
  type ChangePasswordForm,
  type ProfessionalProfileForm,
  type RepresentativeProfileForm,
} from "@/lib/schemas";
import type { Professional, Representative } from "@/types/api";

/**
 * Troca de senha. O backend revoga as sessões de refresh na troca, então o
 * frontend encerra a sessão local e volta ao login — sem fingir que a
 * sessão antiga continua válida.
 */
export function ChangePasswordCard() {
  const { clearSession } = useAuth();
  const router = useRouter();
  const change = useChangePassword();
  const form = useForm<ChangePasswordForm>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await change.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      clearSession();
      router.replace("/login?senha=alterada");
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Trocar senha</CardTitle>
        <CardDescription>
          Ao trocar a senha, todas as sessões são encerradas e você entra de novo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormError error={change.error} />
          <FormField id="password-current" label="Senha atual" error={errors.currentPassword?.message}>
            <Input
              {...fieldA11y("password-current", errors.currentPassword?.message)}
              type="password"
              autoComplete="current-password"
              {...form.register("currentPassword")}
            />
          </FormField>
          <FormField
            id="password-new"
            label="Nova senha"
            error={errors.newPassword?.message}
            hint="Pelo menos 8 caracteres."
          >
            <Input
              {...fieldA11y("password-new", errors.newPassword?.message, "hint")}
              type="password"
              autoComplete="new-password"
              {...form.register("newPassword")}
            />
          </FormField>
          <FormField id="password-confirm" label="Repita a nova senha" error={errors.confirmPassword?.message}>
            <Input
              {...fieldA11y("password-confirm", errors.confirmPassword?.message)}
              type="password"
              autoComplete="new-password"
              {...form.register("confirmPassword")}
            />
          </FormField>
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? "Trocando…" : "Trocar senha"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

// Conta do admin: nome/e-mail/papel em leitura + cartão de troca de
// senha. Admin não tem perfil editável próprio neste MVP.
export function AdminAccountPanel() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader title="Minha conta" description="Dados da conta administrativa." />
      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Conta</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p className="font-medium">{user?.name}</p>
            <p className="text-muted-foreground">{user?.email}</p>
            <p className="text-muted-foreground">Administrador</p>
          </CardContent>
        </Card>
        <ChangePasswordCard />
      </div>
    </>
  );
}

// Perfil do representante: carrega pelo representativeId da sessão;
// sem vínculo, erro claro; com dados, formulário + troca de senha. A key
// com updatedAt remonta o formulário com valores frescos após salvar.
export function RepresentativeProfilePanel() {
  const { user } = useAuth();
  const query = useRepresentative(user?.representativeId ?? null);
  return (
    <>
      <PageHeader title="Meu perfil" />
      {!user?.representativeId ? (
        <ErrorState
          error={new Error("Esta conta não tem perfil de representante vinculado.")}
          title="Perfil indisponível"
        />
      ) : query.isPending ? (
        <LoadingState label="Carregando perfil…" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data ? (
        <div className="grid max-w-3xl gap-4">
          <RepresentativeProfileFormCard
            key={`${query.data.id}-${query.data.updatedAt}`}
            representative={query.data}
          />
          <ChangePasswordCard />
        </div>
      ) : null}
    </>
  );
}

// Formulário nome/WhatsApp do representante. WhatsApp vazio é omitido
// do PATCH; sucesso mostra confirmação e recarrega o usuário da sessão.
function RepresentativeProfileFormCard({ representative }: { representative: Representative }) {
  const { reloadUser } = useAuth();
  const update = useUpdateRepresentativeProfile();
  const [success, setSuccess] = useState<string | null>(null);
  const form = useForm<RepresentativeProfileForm>({
    resolver: zodResolver(representativeProfileSchema),
    defaultValues: { name: representative.name, whatsapp: representative.whatsapp ?? "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setSuccess(null);
    try {
      await update.mutateAsync({
        name: values.name,
        ...(values.whatsapp ? { whatsapp: values.whatsapp } : {}),
      });
      await reloadUser().catch(() => undefined);
      setSuccess("Perfil atualizado.");
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dados pessoais</CardTitle>
        <CardDescription>
          {representative.email} · e-mail de acesso, alterado pelo administrador.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormError error={update.error} />
          <SuccessMessage message={success} />
          <FormField id="profile-name" label="Nome completo" error={errors.name?.message}>
            <Input {...fieldA11y("profile-name", errors.name?.message)} {...form.register("name")} />
          </FormField>
          <FormField id="profile-whatsapp" label="WhatsApp (opcional)" error={errors.whatsapp?.message}>
            <Input
              {...fieldA11y("profile-whatsapp", errors.whatsapp?.message)}
              type="tel"
              {...form.register("whatsapp")}
            />
          </FormField>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? "Salvando…" : "Salvar perfil"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

// Perfil do profissional: idem, pelo professionalId da sessão.
export function ProfessionalProfilePanel() {
  const { user } = useAuth();
  const query = useProfessional(user?.professionalId ?? null);
  return (
    <>
      <PageHeader title="Meu perfil" />
      {!user?.professionalId ? (
        <ErrorState
          error={new Error("Esta conta não tem perfil profissional vinculado.")}
          title="Perfil indisponível"
        />
      ) : query.isPending ? (
        <LoadingState label="Carregando perfil…" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data ? (
        <div className="grid max-w-3xl gap-4">
          <ProfessionalProfileFormCard
            key={`${query.data.id}-${query.data.updatedAt}`}
            professional={query.data}
          />
          <ChangePasswordCard />
        </div>
      ) : null}
    </>
  );
}

// Formulário nome/WhatsApp/especialidade; o cabeçalho mostra tipo,
// registro formatado (ex.: CRN 12345/SP), representante e e-mail em
// leitura, deixando claro o que ele não edita.
function ProfessionalProfileFormCard({ professional }: { professional: Professional }) {
  const { reloadUser } = useAuth();
  const update = useUpdateProfessionalProfile();
  const [success, setSuccess] = useState<string | null>(null);
  const form = useForm<ProfessionalProfileForm>({
    resolver: zodResolver(professionalProfileSchema),
    defaultValues: {
      name: professional.name,
      whatsapp: professional.whatsapp,
      specialty: professional.specialty,
    },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setSuccess(null);
    try {
      await update.mutateAsync(values);
      await reloadUser().catch(() => undefined);
      setSuccess("Perfil atualizado.");
    } catch {
      // Erro da API exibido no formulário.
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dados pessoais</CardTitle>
        <CardDescription>
          {professionalTypeLabel(professional.professionalType)} ·{" "}
          {formatRegistration(
            professional.registrationType,
            professional.registrationNumber,
            professional.registrationState,
          )}{" "}
          · representante {professional.representativeName}
          <span className="block">
            {professional.email} · registro e e-mail são alterados pelo representante
            ou pelo administrador.
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormError error={update.error} />
          <SuccessMessage message={success} />
          <FormField id="prof-profile-name" label="Nome completo" error={errors.name?.message}>
            <Input
              {...fieldA11y("prof-profile-name", errors.name?.message)}
              {...form.register("name")}
            />
          </FormField>
          <FormField id="prof-profile-whatsapp" label="WhatsApp" error={errors.whatsapp?.message}>
            <Input
              {...fieldA11y("prof-profile-whatsapp", errors.whatsapp?.message)}
              type="tel"
              {...form.register("whatsapp")}
            />
          </FormField>
          <FormField id="prof-profile-specialty" label="Especialidade" error={errors.specialty?.message}>
            <Input
              {...fieldA11y("prof-profile-specialty", errors.specialty?.message)}
              {...form.register("specialty")}
            />
          </FormField>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? "Salvando…" : "Salvar perfil"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
