"use client";

/**
 * Rota pública /login — única tela acessível sem autenticação.
 * Formulário de e-mail e senha validado com react-hook-form + Zod
 * (loginSchema) que autentica contra a API via contexto de autenticação.
 * Não existe cadastro público: contas de administrador, representante e
 * profissional de saúde são criadas internamente. Após o login (ou se já
 * houver sessão válida), redireciona para o painel do papel do usuário.
 */

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { Brand } from "@/components/app-shell";
import { FormField, fieldA11y } from "@/components/form-field";
import { FormError, InlineLoading, SuccessMessage } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-context";
import { homeForRole } from "@/lib/auth-routing";
import { loginSchema, type LoginForm } from "@/lib/schemas";

/**
 * Login real contra a API. Não há cadastro público: contas são criadas pelo
 * administrador ou pelo representante responsável.
 */
export default function LoginPage() {
  const { status, user, login } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Formulário controlado com validação Zod (mesmas regras de formato
  // de e-mail/senha usadas no restante do sistema).
  const form = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors } = form.formState;

  // Ao voltar da troca de senha (?senha=alterada), avisa que é preciso
  // entrar de novo com a nova senha. Lê a URL direto, sem useSearchParams,
  // para não exigir fronteira de Suspense nesta página.
  // Quem já tem sessão válida não vê o formulário: vai direto para o
  // painel do seu papel (admin, representante ou profissional).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("senha") === "alterada") {
      setNotice("Senha alterada. Entre novamente com a nova senha.");
    }
  }, []);

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(homeForRole(user.role));
    }
  }, [status, user, router]);

  // Envio: autentica na API e redireciona pelo papel retornado.
  // Em erro, mantém o formulário e exibe a mensagem vinda da API;
  // o botão volta a ficar habilitado (submitting=false só no erro,
  // pois no sucesso a página já está saindo da tela de login).
  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    setSubmitting(true);
    try {
      const loggedUser = await login(values.email, values.password);
      router.replace(homeForRole(loggedUser.role));
    } catch (caught) {
      setError(caught);
      setSubmitting(false);
    }
  });

  // Enquanto a sessão existente é verificada, não mostra o formulário
  // para não piscar a tela de login para quem já está autenticado.
  if (status === "loading") {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <InlineLoading label="Verificando sua sessão…" />
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <Brand className="text-2xl" />
          <p className="mt-2 text-sm text-muted-foreground">
            Representantes, profissionais de saúde e vendas Yampi.
          </p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Entrar</CardTitle>
            <CardDescription>
              Use o e-mail e a senha da sua conta BioFlovit.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <SuccessMessage message={notice} />
              <FormError error={error} />
              <FormField id="login-email" label="E-mail" error={errors.email?.message}>
                <Input
                  {...fieldA11y("login-email", errors.email?.message)}
                  type="email"
                  autoComplete="email"
                  autoFocus
                  {...form.register("email")}
                />
              </FormField>
              <FormField id="login-password" label="Senha" error={errors.password?.message}>
                <Input
                  {...fieldA11y("login-password", errors.password?.message)}
                  type="password"
                  autoComplete="current-password"
                  {...form.register("password")}
                />
              </FormField>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Entrando…" : "Entrar"}
              </Button>
            </form>
          </CardContent>
        </Card>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Sem conta? Fale com o administrador ou com o seu representante.
        </p>
      </div>
    </main>
  );
}
