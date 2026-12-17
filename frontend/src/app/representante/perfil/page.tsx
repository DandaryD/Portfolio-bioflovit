/**
 * Rota /representante/perfil — dados pessoais e senha do representante
 * logado, via RepresentativeProfilePanel.
 * Acesso restrito ao papel REPRESENTATIVE pelo layout pai.
 */

import { RepresentativeProfilePanel } from "@/features/profile";

export default function Page() {
  return <RepresentativeProfilePanel />;
}
