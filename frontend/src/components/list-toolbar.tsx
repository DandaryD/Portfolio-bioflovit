"use client";

/**
 * Barra de ferramentas das listas (profissionais, cupons, pedidos etc.):
 * campo de busca textual e, opcionalmente, filtro por situação
 * (todos/ativos/inativos). Componente controlado: quem guarda o estado
 * da busca/filtro é a tela que o usa; aqui só há apresentação e eventos.
 */

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

/** Filtro de situação das listas: todos, só ativos ou só inativos. */
export type ActiveFilter = "all" | "active" | "inactive";

/**
 * Converte o filtro da interface no parâmetro esperado pela API:
 * "all" vira undefined (não filtrar) e os demais viram booleano.
 */
export function activeFilterValue(filter: ActiveFilter): boolean | undefined {
  return filter === "all" ? undefined : filter === "active";
}

/**
 * Busca textual + filtro de situação opcional (só aparece quando a tela
 * passa active/onActiveChange — ex.: pedidos não têm ativo/inativo).
 * O limite de 150 caracteres acompanha o aceito pela API.
 */
export function ListToolbar({
  searchId,
  search,
  onSearchChange,
  searchPlaceholder,
  active,
  onActiveChange,
}: {
  searchId: string;
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  active?: ActiveFilter;
  onActiveChange?: (value: ActiveFilter) => void;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <div className="min-w-56 flex-1 space-y-2">
        <Label htmlFor={searchId}>Buscar</Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id={searchId}
            type="search"
            value={search}
            placeholder={searchPlaceholder}
            maxLength={150}
            className="pl-9"
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
      </div>
      {active !== undefined && onActiveChange ? (
        <div className="space-y-2">
          <Label htmlFor={`${searchId}-active`}>Situação</Label>
          <NativeSelect
            id={`${searchId}-active`}
            value={active}
            onChange={(event) => onActiveChange(event.target.value as ActiveFilter)}
          >
            <option value="all">Todos</option>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
          </NativeSelect>
        </div>
      ) : null}
    </div>
  );
}
