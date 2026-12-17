/**
 * Rota /admin/representantes — gestão dos representantes comerciais.
 * Exclusiva do administrador: é aqui que representantes são cadastrados e
 * mantidos. Monta o painel RepresentativesPanel da camada de features.
 * Acesso restrito ao papel ADMIN pelo layout pai.
 */

import { RepresentativesPanel } from "@/features/representatives/representatives-panel";

export default function Page() {
  return <RepresentativesPanel />;
}
