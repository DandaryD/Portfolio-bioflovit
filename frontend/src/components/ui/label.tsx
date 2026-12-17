"use client";

/**
 * Primitiva de UI (padrão shadcn/ui) sobre o Label do Radix: rótulo de
 * campo ligado ao controle pelo htmlFor (clicar no rótulo foca o campo).
 * Componente cliente por exigência do Radix. Usado via FormField.
 */

import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cn } from "@/lib/utils";

/** Rótulo de campo; apaga junto quando o controle irmão (peer)
 * está desabilitado. */
const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn(
      "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
      className,
    )}
    {...props}
  />
));
Label.displayName = LabelPrimitive.Root.displayName;

export { Label };
