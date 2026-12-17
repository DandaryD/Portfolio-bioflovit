"use client";

/**
 * Paginação das listas paginadas pela API: mostra total de registros e
 * página atual, com botões Anterior/Próxima. Componente controlado —
 * a página atual vive na tela pai, que refaz a consulta ao mudar.
 * Não renderiza nada quando a lista está vazia (total zero).
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInteger } from "@/lib/format";

/**
 * Controles Anterior/Próxima e resumo "N registros · página X de Y".
 * itemLabel ajusta o substantivo ao contexto (pedidos, profissionais…).
 * Botões desabilitam nas pontas; lista vazia não mostra paginação.
 */
export function Pagination({
  page,
  totalPages,
  total,
  onPageChange,
  itemLabel = "registros",
}: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}) {
  if (total === 0) return null;
  const lastPage = Math.max(totalPages, 1);
  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-3 pt-4"
      aria-label="Paginação"
    >
      <p className="text-sm text-muted-foreground">
        {formatInteger(total)} {itemLabel} · página {page} de {lastPage}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden />
          Anterior
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= lastPage}
          onClick={() => onPageChange(page + 1)}
        >
          Próxima
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
