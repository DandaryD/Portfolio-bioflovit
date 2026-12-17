"use client";

/**
 * Dashboards dos três papéis (página inicial de cada painel).
 *
 * Papel no sistema: resumo de leitura, sem nenhuma ação de escrita.
 * Admin vê SOMENTE quantidade de profissionais e total vendido (definição
 * expressa do MVP); representante vê seus profissionais, pedidos pagos e
 * total; profissional vê total/pedidos pagos do cupom dele e a lista dos
 * seus cupons. Valores vêm prontos do backend (escopo e soma são dele) e
 * são só formatados aqui (lib/format). Estados de carregando/erro com
 * "tentar de novo" seguem o padrão das demais telas.
 */

import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-context";
import {
  useAdminDashboard,
  useProfessionalDashboard,
  useRepresentativeDashboard,
} from "@/features/queries";
import { formatBRL, formatInteger } from "@/lib/format";

// Cartão de métrica reutilizável: rótulo, valor grande e dica opcional
// (ex.: o que entra no total vendido).
function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-3xl font-semibold tracking-tight">{value}</p>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

// Dica exibida sob "Total vendido" nos três dashboards, deixando a regra
// da soma explícita p/ não gerar dúvida de conferência.
const TOTAL_SOLD_HINT =
  "Soma dos pedidos pagos, exceto cancelados e recusados.";

/**
 * Dashboard administrativo: SOMENTE quantidade de profissionais cadastrados
 * e total vendido, por definição expressa do MVP. Operação fica nas
 * páginas de cadastro e pedidos.
 */
export function AdminDashboardPanel() {
  const { user } = useAuth();
  const query = useAdminDashboard();
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={user ? `Olá, ${user.name}.` : undefined}
      />
      {query.isPending ? (
        <LoadingState label="Carregando dashboard…" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <MetricCard
            label="Profissionais cadastrados"
            value={formatInteger(query.data.professionalsCount)}
          />
          <MetricCard
            label="Total vendido"
            value={formatBRL(query.data.totalSold)}
            hint={TOTAL_SOLD_HINT}
          />
        </div>
      )}
    </>
  );
}

// Dashboard do representante: profissionais dele, pedidos pagos e total
// vendido do escopo dele, com saudação pelo nome da sessão.
export function RepresentativeDashboardPanel() {
  const { user } = useAuth();
  const query = useRepresentativeDashboard();
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={user ? `Olá, ${user.name}. Resumo dos seus profissionais.` : undefined}
      />
      {query.isPending ? (
        <LoadingState label="Carregando dashboard…" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Meus profissionais"
            value={formatInteger(query.data.professionalsCount)}
          />
          <MetricCard
            label="Pedidos pagos"
            value={formatInteger(query.data.paidOrdersCount)}
          />
          <MetricCard
            label="Total vendido"
            value={formatBRL(query.data.totalSold)}
            hint={TOTAL_SOLD_HINT}
          />
        </div>
      )}
    </>
  );
}

// Dashboard do profissional: total vendido e pedidos pagos do cupom
// dele + "Meus cupons" (código e situação; vazio orienta falar com o
// representante p/ registrar o cupom Yampi).
export function ProfessionalDashboardPanel() {
  const { user } = useAuth();
  const query = useProfessionalDashboard();
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={user ? `Olá, ${user.name}. Resumo das vendas com o seu cupom.` : undefined}
      />
      {query.isPending ? (
        <LoadingState label="Carregando dashboard…" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <MetricCard
              label="Total vendido"
              value={formatBRL(query.data.totalSold)}
              hint={TOTAL_SOLD_HINT}
            />
            <MetricCard
              label="Pedidos pagos"
              value={formatInteger(query.data.paidOrdersCount)}
            />
          </div>
          <Card className="mt-4">
            <CardHeader>
              <CardTitle>Meus cupons</CardTitle>
            </CardHeader>
            <CardContent>
              {query.data.coupons.length === 0 ? (
                <EmptyState
                  title="Nenhum cupom registrado"
                  description="Fale com o seu representante para registrar o seu cupom Yampi."
                />
              ) : (
                <ul className="divide-y">
                  {query.data.coupons.map((coupon) => (
                    <li
                      key={coupon.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <span className="font-mono font-medium">{coupon.code}</span>
                      <Badge variant={coupon.active ? "success" : "muted"}>
                        {coupon.active ? "Ativo" : "Inativo"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
