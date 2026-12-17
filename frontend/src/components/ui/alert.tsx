/**
 * Primitiva de UI (padrão shadcn/ui): caixa de alerta/mensagem.
 * Variantes: padrão, destrutiva (erro) e sucesso. O papel ARIA muda com
 * a variante — erro é anunciado como "alert", os demais como "status".
 * Usada pelos estados de erro/sucesso de components/states.tsx.
 */

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Variantes de cor do alerta; sucesso usa verde (emerald) próprio,
// erro usa o token destrutivo do tema.
const alertVariants = cva("relative w-full rounded-lg border px-4 py-3 text-sm", {
  variants: {
    variant: {
      default: "bg-card text-foreground",
      destructive: "border-destructive/50 bg-destructive/5 text-destructive",
      success: "border-emerald-600/40 bg-emerald-50 text-emerald-900",
    },
  },
  defaultVariants: { variant: "default" },
});

/** Caixa do alerta; role="alert" no erro (anúncio imediato) e
 * role="status" nos demais casos. */
const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div
    ref={ref}
    role={variant === "destructive" ? "alert" : "status"}
    className={cn(alertVariants({ variant }), className)}
    {...props}
  />
));
Alert.displayName = "Alert";

/** Título curto do alerta (ex.: "Não foi possível carregar"). */
const AlertTitle = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("mb-1 font-medium leading-none", className)} {...props} />
  ),
);
AlertTitle.displayName = "AlertTitle";

/** Corpo do alerta; listas internas já ganham marcadores e recuo. */
const AlertDescription = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("text-sm [&_ul]:list-disc [&_ul]:pl-5", className)} {...props} />
));
AlertDescription.displayName = "AlertDescription";

export { Alert, AlertTitle, AlertDescription };
