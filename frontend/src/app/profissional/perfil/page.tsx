/**
 * Rota /profissional/perfil — dados pessoais/profissionais e senha do
 * profissional logado, via ProfessionalProfilePanel.
 * Acesso restrito ao papel PROFESSIONAL pelo layout pai.
 */

import { ProfessionalProfilePanel } from "@/features/profile";

export default function Page() {
  return <ProfessionalProfilePanel />;
}
