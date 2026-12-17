/**
 * Rota /admin/profissionais — visão do administrador sobre TODOS os
 * profissionais de saúde cadastrados, de todos os representantes.
 * Reusa o mesmo ProfessionalsPanel da área do representante, mas com
 * isAdmin ligado, o que amplia o escopo e as ações disponíveis no painel.
 * Acesso restrito ao papel ADMIN pelo layout pai.
 */

import { ProfessionalsPanel } from "@/features/professionals/professionals-panel";

export default function Page() {
  return <ProfessionalsPanel isAdmin />;
}
