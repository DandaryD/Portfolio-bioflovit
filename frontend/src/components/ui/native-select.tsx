/**
 * Primitiva de UI: <select> nativo do navegador com o visual do sistema
 * (mesma altura/borda/foco do Input). A escolha pelo nativo, e não pelo
 * Select do Radix, está justificada no comentário do componente abaixo.
 * Aceita todas as props nativas de <select> e encaminha a ref.
 */

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Select nativo estilizado no padrão shadcn/ui. Escolha deliberada em vez do
 * Select do Radix: listas de profissionais/representantes podem ser longas e
 * o controle nativo tem busca por teclado, suporte móvel e acessibilidade
 * do próprio sistema operacional.
 */
const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-10 w-full items-center rounded-md border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive",
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
NativeSelect.displayName = "NativeSelect";

export { NativeSelect };
