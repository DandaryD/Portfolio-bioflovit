/**
 * Cabeçalho padrão das páginas internas dos três painéis: título,
 * descrição opcional e uma ação opcional à direita (ex.: botão "Novo").
 * Componente puramente apresentacional, sem estado nem busca de dados.
 */

import type { ReactNode } from "react";

/**
 * Título da página (h1), descrição curta opcional e ação opcional
 * alinhada à direita (tipicamente o botão de criar um novo registro).
 */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
