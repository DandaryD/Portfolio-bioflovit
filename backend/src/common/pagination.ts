/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/common/pagination.ts
 * ------------------------------------------------------------
 * Paginação padronizada das listagens da API.
 *
 * Papel no sistema: define o envelope { data, meta } que toda listagem
 * devolve (representantes, profissionais, cupons, pedidos, solicitações) e
 * converte página/tamanho nos argumentos skip/take do Prisma. Um formato
 * só permite ao frontend ter um componente de lista/paginador reutilizável.
 * ============================================================
 */

/**
 * Envelope de listagem: data é a página atual já serializada; meta traz
 * página, tamanho, total de registros do filtro e total de páginas
 * (0 quando não há registro, para o frontend esconder o paginador).
 */
export interface Paginated<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

/**
 * Monta o envelope a partir da página já buscada e do total contado com o
 * mesmo filtro. Os services buscam página e total na mesma transação, para
 * os dois números descreverem o mesmo instante do banco.
 */
export function paginate<T>(
  data: T[],
  total: number,
  page: number,
  pageSize: number,
): Paginated<T> {
  return {
    data,
    meta: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
    },
  };
}

/** Página (base 1) e tamanho viram skip/take do Prisma. Limites vêm do DTO. */
export function pageArgs(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}
