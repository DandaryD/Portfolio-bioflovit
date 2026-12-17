"use client";

/**
 * Hook de debounce para campos de busca/filtro.
 *
 * Papel no sistema: as listas (cupons, pedidos, profissionais,
 * representantes) buscam no servidor a cada mudança de filtro; sem
 * debounce, cada tecla dispararia uma requisição. Este hook só entrega o
 * novo valor depois de `delayMs` sem mudanças, reduzindo chamadas à API
 * sem atrasar a digitação no campo (que usa o valor imediato).
 */

import { useEffect, useState } from "react";

/** Evita uma requisição por tecla nos campos de busca. */
/**
 * Entradas: valor atual e atraso (padrão 400 ms). Saída: valor "atrasado".
 * Cada mudança reinicia o timer (cleanup do efeito cancela o anterior);
 * o valor inicial é entregue de imediato na montagem.
 */
export function useDebouncedValue<T>(value: T, delayMs = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
