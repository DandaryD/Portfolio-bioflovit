"use client";

/**
 * Utilitários de campo de formulário usados nos formulários do sistema
 * (login, cadastros, perfil): FormField monta label + controle + ajuda/
 * erro de forma acessível e fieldA11y gera os atributos ARIA do controle.
 * Garante o mesmo padrão visual e de acessibilidade em todos os painéis.
 */

import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";

/**
 * Campo de formulário com label ligada ao controle, erro anunciado e
 * texto de ajuda. O `id` deve ser o mesmo do input/select filho.
 */
export function FormField({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Props de acessibilidade do controle conforme erro/ajuda do campo:
 * aria-invalid marca o erro e aria-describedby aponta para a mensagem
 * de erro (prioridade) ou para o texto de ajuda renderizados pelo
 * FormField, para leitores de tela anunciarem o contexto do campo.
 */
export function fieldA11y(id: string, error?: string, hint?: string) {
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
  } as const;
}
