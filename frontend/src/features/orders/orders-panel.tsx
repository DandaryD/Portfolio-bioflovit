"use client";

/**
 * Painel de pedidos da Yampi (admin, representante e profissional).
 *
 * Papel no sistema: lista paginada, somente leitura, dos pedidos
 * recebidos por webhook e atribuídos pelo cupom — checkout e pagamento
 * continuam na Yampi, nada aqui cria/edita pedido. Filtros: busca
 * (número/cupom/profissional, com debounce), status (alias da Yampi),
 * profissional (admin/representante), representante (só admin), somente
 * pagos e período. O escopo é do backend: admin vê tudo, inclusive
 * pedidos sem cupom conhecido ("Sem atribuição"); representante e
 * profissional só os atribuídos a eles. Cada linha leva ao detalhe.
 */

import { useState } from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
import { ListToolbar } from "@/components/list-toolbar";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useOrders,
  useProfessionalOptions,
  useRepresentativeOptions,
} from "@/features/queries";
import { PAGE_SIZE } from "@/lib/constants";
import { formatBRL, formatDateTime } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { Order, Role } from "@/types/api";

// Selo de status do pedido: cancelado/recusado em vermelho, pago
// (paidAt presente) em verde, demais em cinza. Rótulo é o statusName da
// Yampi quando existe, senão o alias cru. Reutilizado no detalhe.
export function OrderStatusBadge({ order }: { order: Order }) {
  const label = order.statusName ?? order.statusAlias;
  if (order.statusAlias === "cancelled" || order.statusAlias === "refused") {
    return <Badge variant="destructive">{label}</Badge>;
  }
  if (order.paidAt) return <Badge variant="success">{label}</Badge>;
  return <Badge variant="muted">{label}</Badge>;
}

/**
 * Pedidos recebidos por webhook da Yampi. Escopo por papel é do backend:
 * admin vê tudo (inclusive sem cupom conhecido), representante e
 * profissional veem somente os atribuídos a eles.
 */
/**
 * Entradas: área do papel (decide título e quais filtros/colunas
 * aparecem) e basePath p/ montar o link do detalhe na área certa.
 * Datas do filtro são dias LOCAIS de quem filtra, convertidas p/ ISO UTC
 * (início/fim do dia) antes de ir à API. Mudar filtro volta à página 1;
 * "Limpar filtros" zera tudo.
 */
export function OrdersPanel({ area, basePath }: { area: Role; basePath: string }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [representativeId, setRepresentativeId] = useState("");
  const [paidOnly, setPaidOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim());
  const debouncedStatus = useDebouncedValue(status.trim());

  const showProfessionalFilter = area !== "PROFESSIONAL";
  const showRepresentativeFilter = area === "ADMIN";
  const professionals = useProfessionalOptions(showProfessionalFilter);
  const representatives = useRepresentativeOptions(showRepresentativeFilter);

  const query = useOrders({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch || undefined,
    status: debouncedStatus || undefined,
    professionalId: showProfessionalFilter && professionalId ? professionalId : undefined,
    representativeId:
      showRepresentativeFilter && representativeId ? representativeId : undefined,
    paidOnly: paidOnly || undefined,
    // O dia escolhido é o dia local de quem filtra; a API recebe ISO UTC.
    dateFrom: dateFrom ? new Date(`${dateFrom}T00:00:00`).toISOString() : undefined,
    dateTo: dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined,
  });

// Envolve um setter de filtro p/ também voltar à página 1 (evita ficar
// numa página que não existe mais após filtrar).
  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

// Zera busca/status/profissional/representante/pagos/período e página.
  const clearFilters = () => {
    setSearch("");
    setStatus("");
    setProfessionalId("");
    setRepresentativeId("");
    setPaidOnly(false);
    setDateFrom("");
    setDateTo("");
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title={area === "PROFESSIONAL" ? "Meus pedidos" : "Pedidos"}
        description="Pedidos da Yampi recebidos por webhook e atribuídos pelo cupom. O checkout e o pagamento continuam na Yampi."
      />

      <ListToolbar
        searchId="orders-search"
        search={search}
        onSearchChange={resetPage(setSearch)}
        searchPlaceholder="Número do pedido, cupom ou profissional"
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2">
          <Label htmlFor="orders-status">Status (alias da Yampi)</Label>
          <Input
            id="orders-status"
            value={status}
            placeholder="Ex.: cancelled, refused"
            maxLength={80}
            onChange={(event) => resetPage(setStatus)(event.target.value)}
          />
        </div>
        {showProfessionalFilter ? (
          <div className="space-y-2">
            <Label htmlFor="orders-professional">Profissional</Label>
            <NativeSelect
              id="orders-professional"
              value={professionalId}
              onChange={(event) => resetPage(setProfessionalId)(event.target.value)}
            >
              <option value="">Todos</option>
              {(professionals.data?.data ?? []).map((professional) => (
                <option key={professional.id} value={professional.id}>
                  {professional.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        {showRepresentativeFilter ? (
          <div className="space-y-2">
            <Label htmlFor="orders-representative">Representante</Label>
            <NativeSelect
              id="orders-representative"
              value={representativeId}
              onChange={(event) => resetPage(setRepresentativeId)(event.target.value)}
            >
              <option value="">Todos</option>
              {(representatives.data?.data ?? []).map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="orders-from">Pedidos a partir de</Label>
          <Input
            id="orders-from"
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(event) => resetPage(setDateFrom)(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="orders-to">Pedidos até</Label>
          <Input
            id="orders-to"
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(event) => resetPage(setDateTo)(event.target.value)}
          />
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-4"
            checked={paidOnly}
            onChange={(event) => resetPage(setPaidOnly)(event.target.checked)}
          />
          Somente pedidos pagos
        </label>
        <Button variant="ghost" size="sm" onClick={clearFilters}>
          Limpar filtros
        </Button>
      </div>

      <Card>
        <CardContent className="p-0 sm:p-2">
          {query.isPending ? (
            <div className="p-4">
              <LoadingState label="Carregando pedidos…" />
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            </div>
          ) : query.data.data.length === 0 ? (
            <EmptyState
              title="Nenhum pedido encontrado"
              description="Pedidos aparecem aqui quando a Yampi envia o webhook. Ajuste os filtros se esperava resultados."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pedido</TableHead>
                  <TableHead>Status</TableHead>
                  {area !== "PROFESSIONAL" ? <TableHead>Atribuição</TableHead> : null}
                  <TableHead>Cupom</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.data.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      <span className="block font-medium">#{order.yampiOrderNumber}</span>
                      <span className="block text-xs text-muted-foreground">
                        {formatDateTime(order.orderedAt)}
                        {order.paidAt ? ` · pago em ${formatDateTime(order.paidAt)}` : ""}
                      </span>
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge order={order} />
                    </TableCell>
                    {area !== "PROFESSIONAL" ? (
                      <TableCell>
                        {order.professionalName ? (
                          <>
                            <span className="block">{order.professionalName}</span>
                            {area === "ADMIN" && order.representativeName ? (
                              <span className="block text-xs text-muted-foreground">
                                {order.representativeName}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-muted-foreground">Sem atribuição</span>
                        )}
                      </TableCell>
                    ) : null}
                    <TableCell className="font-mono">{order.couponCode ?? "—"}</TableCell>
                    <TableCell className="text-right font-medium">
                      {formatBRL(order.valueTotal)}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`${basePath}/${order.id}`}>
                            <Eye aria-hidden />
                            Detalhe
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {query.data ? (
        <Pagination
          page={query.data.meta.page}
          totalPages={query.data.meta.totalPages}
          total={query.data.meta.total}
          onPageChange={setPage}
          itemLabel="pedidos"
        />
      ) : null}
    </>
  );
}
