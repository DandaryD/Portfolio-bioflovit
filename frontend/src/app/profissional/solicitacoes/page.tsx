/**
 * Rota /profissional/solicitacoes — onde o profissional solicita amostra
 * de produto ou bolsa para congresso/evento e acompanha o status das
 * próprias solicitações (pendente, aprovada/recusada, atendida).
 * Quem decide é só o administrador; o representante não participa.
 * Monta o ProfessionalRequestsPanel. Restrito ao papel PROFESSIONAL.
 */

import { ProfessionalRequestsPanel } from "@/features/requests/requests-panel";

export default function Page() {
  return <ProfessionalRequestsPanel />;
}
