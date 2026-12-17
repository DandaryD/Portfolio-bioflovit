/**
 * Rota /representante/cupons — cupons Yampi dos profissionais deste
 * representante. Reusa o CouponsPanel compartilhado com o admin; o
 * escopo exibido é definido pela API conforme o usuário logado.
 * Acesso restrito ao papel REPRESENTATIVE pelo layout pai.
 */

import { CouponsPanel } from "@/features/coupons/coupons-panel";

export default function Page() {
  return <CouponsPanel />;
}
