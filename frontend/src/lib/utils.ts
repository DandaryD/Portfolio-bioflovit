/**
 * Utilitário mínimo de classes CSS (padrão shadcn/ui).
 *
 * Papel no sistema: `cn` combina classes condicionais (clsx) e resolve
 * conflitos de utilitários Tailwind mantendo a última (tailwind-merge),
 * ex.: cn("p-2", cond && "p-4") resulta só em "p-4". Usado pelos
 * componentes de UI para aceitar className de quem chama sem duplicar
 * utilitários contraditórios.
 */

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// Entrada: lista de ClassValue (strings, objetos condicionais, arrays).
// Saída: string única de classes já deduplicada/resolvida.
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
