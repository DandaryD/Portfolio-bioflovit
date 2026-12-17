"use client";

/**
 * Botão "Buscar ID na Yampi" reutilizável nos formulários de cupom.
 *
 * Papel no sistema: o cupom é criado MANUALMENTE na Yampi e registrado no
 * BioFlovit com código + ID externo (promocode_id), pois é o ID que o
 * webhook usa p/ atribuir pedidos. Este botão poupa a digitação do ID:
 * valida o código localmente, chama POST /yampi/coupons/resolve e entrega
 * o resultado ao formulário via onResolved. Se a consulta falhar (ex.:
 * credenciais Yampi ausentes no servidor), o erro da API é exibido e o ID
 * continua podendo ser digitado manualmente — nada fica bloqueado.
 */

import { useState } from "react";
import { SearchCheck } from "lucide-react";
import { ErrorState, SuccessMessage } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useResolveCoupon } from "@/features/queries";
import { isValidCouponCode } from "@/lib/schemas";
import type { ResolvedCoupon } from "@/types/api";

/**
 * Botão "Buscar ID na Yampi": chama POST /yampi/coupons/resolve com o
 * código já criado manualmente na Yampi e devolve o ID ao formulário.
 * Sem credenciais Yampi no servidor, a API responde erro claro e o ID
 * continua podendo ser digitado manualmente.
 */
/**
 * Entradas: código atual do formulário e callback onResolved(coupon).
 * Saída: botão + mensagens (erro local, erro da API ou sucesso citando
 * código/ID e se está inativo na Yampi). O código é normalizado p/
 * maiúsculas antes da consulta, como no cadastro.
 */
export function ResolveCouponButton({
  code,
  onResolved,
}: {
  code: string;
  onResolved: (coupon: ResolvedCoupon) => void;
}) {
  const resolve = useResolveCoupon();
  const [localError, setLocalError] = useState<string | null>(null);
  const [found, setFound] = useState<string | null>(null);

  const handleClick = async () => {
    const normalized = code.trim().toUpperCase();
    setFound(null);
    if (!normalized || !isValidCouponCode(normalized)) {
      setLocalError("Informe primeiro um código de cupom válido.");
      return;
    }
    setLocalError(null);
    try {
      const coupon = await resolve.mutateAsync(normalized);
      onResolved(coupon);
      setFound(
        `Cupom ${coupon.code} encontrado na Yampi (ID ${coupon.yampiPromocodeId})` +
          (coupon.active ? "." : ", mas está inativo lá."),
      );
    } catch {
      // O erro da API é exibido abaixo, como veio.
    }
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={resolve.isPending}
        onClick={() => void handleClick()}
      >
        <SearchCheck aria-hidden />
        {resolve.isPending ? "Buscando na Yampi…" : "Buscar ID na Yampi"}
      </Button>
      {localError ? (
        <p role="alert" className="text-sm text-destructive">
          {localError}
        </p>
      ) : null}
      {resolve.isError ? (
        <ErrorState error={resolve.error} title="Não foi possível consultar a Yampi" />
      ) : null}
      <SuccessMessage message={found} />
    </div>
  );
}
