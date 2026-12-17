/**
 * Rota /admin/cupons — cupons Yampi vistos pelo administrador.
 * Reusa o CouponsPanel (compartilhado com a área do representante); o
 * escopo do que é exibido é definido pela API conforme o papel logado.
 * Acesso restrito ao papel ADMIN pelo layout pai.
 */

import { CouponsPanel } from "@/features/coupons/coupons-panel";

export default function Page() {
  return <CouponsPanel />;
}
