/**
 * Primitiva de UI (padrão shadcn/ui): bloco pulsante que ocupa o lugar
 * do conteúdo enquanto os dados carregam (ver LoadingState em states).
 * O tamanho é definido por quem usa, via className.
 */

import { cn } from "@/lib/utils";

/** Bloco pulsante de carregamento; tamanho via className. */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} {...props} />;
}

export { Skeleton };
