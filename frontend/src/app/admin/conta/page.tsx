/**
 * Rota /admin/conta — dados da própria conta do administrador logado
 * (perfil e troca de senha), via AdminAccountPanel.
 * É a tela pessoal do admin, distinta das telas de gestão de terceiros.
 * Acesso restrito ao papel ADMIN pelo layout pai.
 */

import { AdminAccountPanel } from "@/features/profile";

export default function Page() {
  return <AdminAccountPanel />;
}
