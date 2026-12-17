/**
 * Rota /representante/profissionais — "Meus profissionais": cadastro e
 * gestão dos profissionais de saúde vinculados a ESTE representante
 * (inclui registrar o cupom Yampi de cada um).
 * Reusa o ProfessionalsPanel com isAdmin desligado: escopo limitado à
 * carteira do representante, sem visão global do administrador.
 * Acesso restrito ao papel REPRESENTATIVE pelo layout pai.
 */

import { ProfessionalsPanel } from "@/features/professionals/professionals-panel";

export default function Page() {
  return <ProfessionalsPanel isAdmin={false} />;
}
