"use client";

/**
 * Estados de interface compartilhados por todas as telas: carregando
 * (esqueleto e indicador inline), erro com opção de tentar de novo,
 * erro de formulário, mensagem de sucesso e lista vazia.
 * Centralizar aqui mantém textos, ícones e acessibilidade consistentes
 * entre admin, representante e profissional.
 */

import { AlertCircle, CheckCircle2, Inbox, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessages } from "@/lib/api";

/** Carregamento de uma área inteira: três blocos-esqueleto pulsantes,
 * com rótulo acessível (role="status") para leitores de tela. */
export function LoadingState({ label = "Carregando…" }: { label?: string }) {
  return (
    <div className="space-y-3" role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-2/3" />
    </div>
  );
}

/** Carregamento compacto em linha (spinner + texto), usado em telas
 * de espera como a verificação de sessão da raiz e do login. */
export function InlineLoading({ label = "Carregando…" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label}
    </span>
  );
}

/**
 * Erro ao carregar dados: lista as mensagens extraídas do erro da API
 * (errorMessages) sem reescrevê-las e, se a tela passar onRetry, oferece
 * "Tentar novamente" (tipicamente refaz a consulta que falhou).
 */
export function ErrorState({
  error,
  onRetry,
  title = "Não foi possível carregar",
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  const messages = errorMessages(error);
  return (
    <Alert variant="destructive">
      <AlertTitle className="flex items-center gap-2">
        <AlertCircle className="size-4" aria-hidden />
        {title}
      </AlertTitle>
      <AlertDescription>
        {messages.length === 1 ? (
          <p>{messages[0]}</p>
        ) : (
          <ul>
            {messages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
        {onRetry ? (
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            Tentar novamente
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

/** Erros da API dentro de formulários, sem reescrever a mensagem do backend. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return <ErrorState error={error} title="Não foi possível concluir" />;
}

/** Confirmação de ação concluída; sem mensagem, não renderiza nada.
 * Usada, por exemplo, no aviso de senha alterada na tela de login. */
export function SuccessMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="success">
      <AlertDescription className="flex items-center gap-2">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden />
        {message}
      </AlertDescription>
    </Alert>
  );
}

/** Lista/resultado vazio: ícone, título e explicação opcional do que
 * fazer (ex.: nenhum profissional cadastrado ainda). */
export function EmptyState({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <Inbox className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-medium">{title}</p>
      {description ? (
        <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}
