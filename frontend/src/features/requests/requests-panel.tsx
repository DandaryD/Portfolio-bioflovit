"use client";

/**
 * Solicitações de amostra e bolsa de congresso/evento.
 *
 * Papel no sistema: o PROFISSIONAL cria (formulários de amostra e de
 * bolsa) e acompanha as próprias solicitações com status; SOMENTE o ADMIN
 * lista todas, filtra por tipo/status e revisa (aprovar/recusar a partir
 * de pendente, concluir a partir de aprovada), com nota de revisão
 * opcional e botão WhatsApp ao lado de cada uma p/ falar com o
 * profissional. REPRESENTANTE não tem tela, menu nem acesso aos endpoints
 * (backend responde 403) — por isso não há painel dele aqui. Valor da
 * bolsa trafega em centavos inteiros e é formatado sem float.
 */

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { GraduationCap, MessageCircle, PackagePlus } from "lucide-react";
import { useForm } from "react-hook-form";
import { FormField, fieldA11y } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import {
  EmptyState,
  ErrorState,
  FormError,
  LoadingState,
  SuccessMessage,
} from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useCreateRequest,
  useRequests,
  useReviewRequest,
} from "@/features/queries";
import {
  PAGE_SIZE,
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
} from "@/lib/constants";
import { formatBRLFromCents, formatDate, formatDateTime } from "@/lib/format";
import {
  congressRequestSchema,
  sampleRequestSchema,
  toCongressRequestInput,
  toSampleRequestInput,
  type CongressRequestForm,
  type SampleRequestForm,
} from "@/lib/schemas";
import { requestWhatsappMessage, whatsappLink } from "@/lib/whatsapp";
import type {
  ProfessionalRequest,
  ProfessionalRequestStatus,
  ProfessionalRequestType,
} from "@/types/api";

/**
 * Solicitações de amostra e bolsa de congresso/evento.
 * Profissional cria e vê as próprias; somente o admin revisa.
 * Representante não tem acesso a esta tela nem aos endpoints.
 */

// Cor do selo por status: pendente destaque, aprovada verde, recusada
// vermelha, concluída cinza. Rótulos vêm de REQUEST_STATUS_LABELS.
const STATUS_VARIANT: Record<
  ProfessionalRequestStatus,
  "default" | "success" | "destructive" | "muted"
> = {
  PENDING: "default",
  APPROVED: "success",
  REJECTED: "destructive",
  FULFILLED: "muted",
};

// Resumo de uma linha da solicitação: amostra = produto + quantidade;
// bolsa = evento + data + valor formatado dos centavos. Ausências viram
// "—" em vez de quebrar a tabela.
function requestSummary(request: ProfessionalRequest): string {
  if (request.type === "SAMPLE") {
    return `${request.productName ?? "—"} · ${request.quantity ?? 0} un.`;
  }
  const amount =
    request.requestedAmountCents !== null
      ? formatBRLFromCents(BigInt(request.requestedAmountCents))
      : "—";
  return `${request.eventName ?? "—"} · ${formatDate(request.eventDate)} · ${amount}`;
}

/** Contato do admin com o profissional pelo WhatsApp cadastrado. */
/**
 * Botão WhatsApp do ADMIN (só aparece na tabela com revisão): monta o
 * link wa.me com mensagem pronta conforme o tipo (lib/whatsapp) e abre
 * em nova aba com rel seguro. Sem WhatsApp válido cadastrado, o botão
 * fica desabilitado com o motivo no title — nunca um link quebrado.
 */
function WhatsappButton({ request }: { request: ProfessionalRequest }) {
  const link = whatsappLink(
    request.professionalWhatsapp,
    requestWhatsappMessage(request.professionalName, request.type),
  );
  if (!link) {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled
        title="Profissional sem WhatsApp válido cadastrado"
      >
        <MessageCircle className="size-4" aria-hidden />
        WhatsApp
      </Button>
    );
  }
  return (
    <Button size="sm" variant="outline" asChild>
      <a href={link} target="_blank" rel="noopener noreferrer">
        <MessageCircle className="size-4" aria-hidden />
        WhatsApp
      </a>
    </Button>
  );
}

/**
 * Tabela compartilhada: profissional vê as próprias (showProfessional
 * falso, sem ações); admin vê profissional/representante e, com onReview,
 * as ações WhatsApp + Aprovar/Recusar (pendente) ou Concluir (aprovada).
 * Detalhes incluem observações/justificativa e a nota de revisão c/ autor.
 */
function RequestsTable({
  requests,
  showProfessional,
  onReview,
}: {
  requests: ProfessionalRequest[];
  showProfessional: boolean;
  onReview?: (request: ProfessionalRequest, status: ProfessionalRequestStatus) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Tipo</TableHead>
          <TableHead>Detalhes</TableHead>
          {showProfessional ? <TableHead>Profissional</TableHead> : null}
          <TableHead>Solicitado em</TableHead>
          <TableHead>Status</TableHead>
          {onReview ? <TableHead className="text-right">Ações</TableHead> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {requests.map((request) => (
          <TableRow key={request.id}>
            <TableCell>{REQUEST_TYPE_LABELS[request.type]}</TableCell>
            <TableCell>
              <div>{requestSummary(request)}</div>
              {request.notes ? (
                <div className="text-xs text-muted-foreground">{request.notes}</div>
              ) : null}
              {request.justification ? (
                <div className="text-xs text-muted-foreground">
                  {request.justification}
                </div>
              ) : null}
              {request.reviewNote ? (
                <div className="text-xs text-muted-foreground">
                  Revisão: {request.reviewNote}
                  {request.reviewedByName ? ` (${request.reviewedByName})` : ""}
                </div>
              ) : null}
            </TableCell>
            {showProfessional ? (
              <TableCell>
                <div>{request.professionalName}</div>
                <div className="text-xs text-muted-foreground">
                  Rep.: {request.representativeName}
                </div>
              </TableCell>
            ) : null}
            <TableCell>{formatDateTime(request.createdAt)}</TableCell>
            <TableCell>
              <Badge variant={STATUS_VARIANT[request.status]}>
                {REQUEST_STATUS_LABELS[request.status]}
              </Badge>
            </TableCell>
            {onReview ? (
              <TableCell>
                <div className="flex flex-wrap justify-end gap-2">
                  <WhatsappButton request={request} />
                  {request.status === "PENDING" ? (
                    <>
                      <Button size="sm" onClick={() => onReview(request, "APPROVED")}>
                        Aprovar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onReview(request, "REJECTED")}
                      >
                        Recusar
                      </Button>
                    </>
                  ) : null}
                  {request.status === "APPROVED" ? (
                    <Button size="sm" onClick={() => onReview(request, "FULFILLED")}>
                      Concluir
                    </Button>
                  ) : null}
                </div>
              </TableCell>
            ) : null}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// Tela do profissional: os dois formulários lado a lado + "Minhas
// solicitações" paginadas (somente leitura de status) e confirmação de
// envio. A análise é da administração; aqui nada é aprovado.
export function ProfessionalRequestsPanel() {
  const [page, setPage] = useState(1);
  const [success, setSuccess] = useState<string | null>(null);
  const query = useRequests({ page, pageSize: PAGE_SIZE });

  return (
    <>
      <PageHeader
        title="Solicitações"
        description="Solicite amostra de produto ou bolsa para congresso e eventos. A análise é feita pela administração e o status aparece aqui."
      />
      <div className="mb-4">
        <SuccessMessage message={success} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SampleForm onSaved={() => setSuccess("Solicitação de amostra enviada.")} />
        <CongressForm onSaved={() => setSuccess("Solicitação de bolsa enviada.")} />
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Minhas solicitações</CardTitle>
        </CardHeader>
        <CardContent className="p-0 sm:p-2">
          {query.isPending ? (
            <div className="p-4">
              <LoadingState label="Carregando solicitações…" />
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            </div>
          ) : query.data.data.length === 0 ? (
            <EmptyState
              title="Nenhuma solicitação ainda"
              description="Use os formulários acima para solicitar amostra ou bolsa."
            />
          ) : (
            <RequestsTable requests={query.data.data} showProfessional={false} />
          )}
        </CardContent>
      </Card>
      {query.data ? (
        <Pagination
          page={query.data.meta.page}
          totalPages={query.data.meta.totalPages}
          total={query.data.meta.total}
          onPageChange={setPage}
          itemLabel="solicitações"
        />
      ) : null}
    </>
  );
}

// Formulário de amostra: produto, quantidade e observações opcionais
// (sampleRequestSchema). Sucesso limpa o formulário e avisa o painel.
function SampleForm({ onSaved }: { onSaved: () => void }) {
  const create = useCreateRequest();
  const form = useForm<SampleRequestForm>({
    resolver: zodResolver(sampleRequestSchema),
    defaultValues: { productName: "", quantity: 1, notes: "" },
  });
  const submit = form.handleSubmit(async (values) => {
    try {
      await create.mutateAsync(toSampleRequestInput(values));
      form.reset();
      onSaved();
    } catch {
      // Erro exibido abaixo.
    }
  });
  const errors = form.formState.errors;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PackagePlus className="size-5" aria-hidden />
          Solicitar amostra
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <FormError error={create.error} />
          <FormField id="sample-product" label="Produto" error={errors.productName?.message}>
            <Input
              {...fieldA11y("sample-product", errors.productName?.message)}
              {...form.register("productName")}
              placeholder="Nome do produto"
            />
          </FormField>
          <FormField id="sample-quantity" label="Quantidade" error={errors.quantity?.message}>
            <Input
              {...fieldA11y("sample-quantity", errors.quantity?.message)}
              type="number"
              min={1}
              step={1}
              {...form.register("quantity")}
            />
          </FormField>
          <FormField id="sample-notes" label="Observações (opcional)" error={errors.notes?.message}>
            <Input
              {...fieldA11y("sample-notes", errors.notes?.message)}
              {...form.register("notes")}
            />
          </FormField>
          <Button type="submit" disabled={create.isPending}>
            Enviar solicitação de amostra
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

// Formulário de bolsa: evento, data, valor em reais (texto convertido
// p/ centavos no conversor), local e justificativa opcionais.
function CongressForm({ onSaved }: { onSaved: () => void }) {
  const create = useCreateRequest();
  const form = useForm<CongressRequestForm>({
    resolver: zodResolver(congressRequestSchema),
    defaultValues: {
      eventName: "",
      eventDate: "",
      eventLocation: "",
      amountReais: "",
      justification: "",
    },
  });
  const submit = form.handleSubmit(async (values) => {
    try {
      await create.mutateAsync(toCongressRequestInput(values));
      form.reset();
      onSaved();
    } catch {
      // Erro exibido abaixo.
    }
  });
  const errors = form.formState.errors;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GraduationCap className="size-5" aria-hidden />
          Solicitar bolsa para congresso/evento
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <FormError error={create.error} />
          <FormField id="congress-name" label="Congresso ou evento" error={errors.eventName?.message}>
            <Input
              {...fieldA11y("congress-name", errors.eventName?.message)}
              {...form.register("eventName")}
              placeholder="Nome do congresso ou evento"
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="congress-date" label="Data do evento" error={errors.eventDate?.message}>
              <Input
                {...fieldA11y("congress-date", errors.eventDate?.message)}
                type="date"
                {...form.register("eventDate")}
              />
            </FormField>
            <FormField id="congress-amount" label="Valor solicitado (R$)" error={errors.amountReais?.message}>
              <Input
                {...fieldA11y("congress-amount", errors.amountReais?.message)}
                inputMode="decimal"
                placeholder="1.500,00"
                {...form.register("amountReais")}
              />
            </FormField>
          </div>
          <FormField id="congress-location" label="Local (opcional)" error={errors.eventLocation?.message}>
            <Input
              {...fieldA11y("congress-location", errors.eventLocation?.message)}
              {...form.register("eventLocation")}
              placeholder="Cidade/UF"
            />
          </FormField>
          <FormField id="congress-justification" label="Justificativa (opcional)" error={errors.justification?.message}>
            <Input
              {...fieldA11y("congress-justification", errors.justification?.message)}
              {...form.register("justification")}
            />
          </FormField>
          <Button type="submit" disabled={create.isPending}>
            Enviar solicitação de bolsa
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/**
 * Tela do admin (único que revisa): filtros de tipo/status, tabela com
 * profissional e ações, e diálogo de confirmação da revisão com nota
 * opcional (até 1000 caracteres; vazia é omitida). Confirmar chama
 * PATCH /requests/:id/review e mostra o novo status na mensagem.
 */
export function AdminRequestsPanel() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState<"" | ProfessionalRequestType>("");
  const [status, setStatus] = useState<"" | ProfessionalRequestStatus>("");
  const [success, setSuccess] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<{
    request: ProfessionalRequest;
    status: ProfessionalRequestStatus;
  } | null>(null);
  const [note, setNote] = useState("");
  const review = useReviewRequest();
  const query = useRequests({
    page,
    pageSize: PAGE_SIZE,
    type: type || undefined,
    status: status || undefined,
  });

// Confirma a revisão escolhida (aprovar/recusar/concluir) com a nota;
// erro da API fica no diálogo, sem fechar nem perder o texto digitado.
  const confirmReview = async () => {
    if (!reviewing) return;
    try {
      await review.mutateAsync({
        id: reviewing.request.id,
        input: { status: reviewing.status, reviewNote: note.trim() || undefined },
      });
      setSuccess(
        `Solicitação de ${reviewing.request.professionalName} marcada como ${REQUEST_STATUS_LABELS[reviewing.status].toLowerCase()}.`,
      );
      setReviewing(null);
      setNote("");
    } catch {
      // Erro exibido no diálogo.
    }
  };

  return (
    <>
      <PageHeader
        title="Solicitações"
        description="Amostras e bolsas de congresso/evento solicitadas pelos profissionais. Somente a administração aprova, recusa e conclui."
      />
      <div className="mb-4">
        <SuccessMessage message={success} />
      </div>
      <div className="mb-4 grid max-w-xl gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="requests-type">Tipo</Label>
          <NativeSelect
            id="requests-type"
            value={type}
            onChange={(event) => {
              setType(event.target.value as "" | ProfessionalRequestType);
              setPage(1);
            }}
          >
            <option value="">Todos os tipos</option>
            <option value="SAMPLE">{REQUEST_TYPE_LABELS.SAMPLE}</option>
            <option value="CONGRESS">{REQUEST_TYPE_LABELS.CONGRESS}</option>
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="requests-status">Status</Label>
          <NativeSelect
            id="requests-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as "" | ProfessionalRequestStatus);
              setPage(1);
            }}
          >
            <option value="">Todos os status</option>
            {(Object.keys(REQUEST_STATUS_LABELS) as ProfessionalRequestStatus[]).map(
              (value) => (
                <option key={value} value={value}>
                  {REQUEST_STATUS_LABELS[value]}
                </option>
              ),
            )}
          </NativeSelect>
        </div>
      </div>

      <Card>
        <CardContent className="p-0 sm:p-2">
          {query.isPending ? (
            <div className="p-4">
              <LoadingState label="Carregando solicitações…" />
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            </div>
          ) : query.data.data.length === 0 ? (
            <EmptyState
              title="Nenhuma solicitação encontrada"
              description="Quando um profissional solicitar amostra ou bolsa, ela aparece aqui."
            />
          ) : (
            <RequestsTable
              requests={query.data.data}
              showProfessional
              onReview={(request, next) => {
                setNote("");
                setReviewing({ request, status: next });
              }}
            />
          )}
        </CardContent>
      </Card>
      {query.data ? (
        <Pagination
          page={query.data.meta.page}
          totalPages={query.data.meta.totalPages}
          total={query.data.meta.total}
          onPageChange={setPage}
          itemLabel="solicitações"
        />
      ) : null}

      <Dialog
        open={reviewing !== null}
        onOpenChange={(open) => !open && setReviewing(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reviewing
                ? `${REQUEST_STATUS_LABELS[reviewing.status]} — ${REQUEST_TYPE_LABELS[reviewing.request.type]}`
                : ""}
            </DialogTitle>
            <DialogDescription>
              {reviewing
                ? `${reviewing.request.professionalName} · ${requestSummary(reviewing.request)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <FormError error={review.error} />
          <FormField id="review-note" label="Nota da revisão (opcional)">
            <Input
              id="review-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={1000}
            />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewing(null)}>
              Cancelar
            </Button>
            <Button disabled={review.isPending} onClick={() => void confirmReview()}>
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
