"use client";

/**
 * Detalhe de um pedido da Yampi (somente leitura).
 *
 * Papel no sistema: mostra atribuição (cupom/profissional/representante,
 * ou "sem atribuição"), status/datas, valores (produtos, frete, desconto,
 * total) e itens com subtotal calculado sem ponto flutuante
 * (formatLineTotal). Sem dados do comprador: CPF, endereço e telefone não
 * são persistidos pelo BioFlovit (minimização), logo nem aparecem aqui.
 * O acesso ao pedido é escopado pelo backend conforme o papel.
 */

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { OrderStatusBadge } from "@/features/orders/orders-panel";
import { useOrder } from "@/features/queries";
import { formatBRL, formatDateTime, formatLineTotal } from "@/lib/format";

// Linha rótulo/valor dos cartões de atribuição e valores.
function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-b py-2 last:border-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

/**
 * Detalhe do pedido. Sem dados do comprador: o BioFlovit não persiste CPF,
 * endereço ou telefone (minimização LGPD do contrato).
 */
// Entradas: id interno do pedido e href de volta à lista da área.
// Trata carregando/erro (com tentar de novo) e renderiza os cartões;
// itens vazios mostram estado vazio em vez de tabela quebrada.
export function OrderDetail({ id, backHref }: { id: string; backHref: string }) {
  const query = useOrder(id);

  return (
    <>
      <Button variant="ghost" size="sm" className="mb-4" asChild>
        <Link href={backHref}>
          <ArrowLeft aria-hidden />
          Voltar aos pedidos
        </Link>
      </Button>

      {query.isPending ? (
        <LoadingState label="Carregando pedido…" />
      ) : query.isError ? (
        <ErrorState
          error={query.error}
          title="Não foi possível carregar o pedido"
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <PageHeader
            title={`Pedido #${query.data.yampiOrderNumber}`}
            description={`ID Yampi ${query.data.yampiOrderId} · feito em ${formatDateTime(query.data.orderedAt)}`}
            action={<OrderStatusBadge order={query.data} />}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Atribuição</CardTitle>
              </CardHeader>
              <CardContent>
                <dl>
                  <DetailRow label="Cupom" value={query.data.couponCode ?? "Sem cupom conhecido"} />
                  <DetailRow
                    label="Profissional"
                    value={query.data.professionalName ?? "Sem atribuição"}
                  />
                  <DetailRow
                    label="Representante"
                    value={query.data.representativeName ?? "Sem atribuição"}
                  />
                  <DetailRow
                    label="Pago em"
                    value={query.data.paidAt ? formatDateTime(query.data.paidAt) : "Ainda não pago"}
                  />
                  <DetailRow label="Status na Yampi" value={query.data.statusName ?? query.data.statusAlias} />
                  <DetailRow label="Última atualização" value={formatDateTime(query.data.updatedAt)} />
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Valores</CardTitle>
              </CardHeader>
              <CardContent>
                <dl>
                  <DetailRow label="Produtos" value={formatBRL(query.data.valueProducts)} />
                  <DetailRow label="Frete" value={formatBRL(query.data.valueShipment)} />
                  <DetailRow label="Desconto" value={formatBRL(query.data.valueDiscount)} />
                  <DetailRow
                    label="Total do pedido"
                    value={<span className="text-base">{formatBRL(query.data.valueTotal)}</span>}
                  />
                </dl>
              </CardContent>
            </Card>
          </div>

          <Card className="mt-4">
            <CardHeader>
              <CardTitle>Itens</CardTitle>
            </CardHeader>
            <CardContent className="p-0 sm:p-2">
              {query.data.items.length === 0 ? (
                <EmptyState title="Sem itens registrados" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Produto</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead className="text-right">Qtd.</TableHead>
                      <TableHead className="text-right">Preço unitário</TableHead>
                      <TableHead className="text-right">Subtotal</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {query.data.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">{item.title}</TableCell>
                        <TableCell className="font-mono">{item.sku ?? "—"}</TableCell>
                        <TableCell className="text-right">{item.quantity}</TableCell>
                        <TableCell className="text-right">{formatBRL(item.unitPrice)}</TableCell>
                        <TableCell className="text-right font-medium">
                          {formatLineTotal(item.unitPrice, item.quantity)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
