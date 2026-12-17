/**
 * Primitiva de UI (padrão shadcn/ui): selo/etiqueta curta de status
 * (ex.: ativo/inativo, situação do pedido ou da solicitação).
 * Variantes de cor via class-variance-authority (cva); sem comportamento,
 * é apenas apresentação. badgeVariants é exportado para reuso de estilo.
 */

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Cores por significado: primária, secundária, destrutiva (erro/negado),
// contorno, sucesso (verde) e apagada (neutro/inativo).
const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        destructive: "border-transparent bg-destructive text-destructive-foreground",
        outline: "text-foreground",
        success: "border-transparent bg-emerald-100 text-emerald-900",
        muted: "border-transparent bg-muted text-muted-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

/** Selo de status; recebe o texto como children. */
function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
