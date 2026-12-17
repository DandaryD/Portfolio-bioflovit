/**
 * Primitiva de UI (padrão shadcn/ui): campo de texto de uma linha.
 * Padroniza altura, borda, foco visível e estado desabilitado; quando
 * aria-invalid="true" (erro de validação), a borda fica destrutiva.
 * Aceita todas as props nativas de <input> e encaminha a ref.
 */

import * as React from "react";
import { cn } from "@/lib/utils";

/** Campo de texto padronizado; borda destrutiva quando inválido. */
const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        "flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
