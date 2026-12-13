import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, Pencil, Send, X } from "lucide-react";
import {
  approveQuote,
  cancelQuote,
  faultKeys,
  fetchQuotePdf,
  quoteKeys,
  quoteQuery,
  rejectQuote,
  sendQuote,
  type RepairQuote,
} from "@/api/queries";
import { errorMessage } from "@/api/errors";
import { toDisplay } from "@/lib/date";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import { enumLabel } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { canReadQuotes, canWriteQuotes, quoteActions, quoteHasAmount } from "@/lib/quotes";
import { cn } from "@/lib/utils";
import { FileOffer } from "@/components/billing/FileOffer";
import { DetailSkeleton, DetailError } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { QuoteStatusChip } from "@/components/ui/status-chip";
import { toast } from "@/lib/toast";

function useQuoteMutation<TInput>(run: (input: TInput) => Promise<RepairQuote>) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    mutationFn: run,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: quoteKeys.all }),
        // Approval opens a fault.
        queryClient.invalidateQueries({ queryKey: faultKeys.all }),
      ]);
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
}

/**
 * One quote: what it offers, for how much, and where it stands. A draft can be
 * edited and sent; a sent quote waits for the customer, whose answer the office
 * records from the signed PDF (or the customer gives in the portal). An
 * approved quote links to the fault it opened.
 */
export function RepairQuoteDetailScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const { id } = useParams({ strict: false }) as { id: string };
  const allowed = canReadQuotes(role);
  const query = useQuery({ ...quoteQuery(id), enabled: allowed });
  const [dialog, setDialog] = useState<"send" | "approve" | "reject" | "cancel" | null>(null);

  const send = useQuoteMutation(() => sendQuote(id));
  const approve = useQuoteMutation((body: { decided_by_name: string; reason: string }) => approveQuote(id, body));
  const reject = useQuoteMutation((body: { decided_by_name: string; reason: string }) => rejectQuote(id, body));
  const cancel = useQuoteMutation(() => cancelQuote(id));

  if (!allowed) return <PlanRestricted titleKey="quote.restricted" />;
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <DetailError
        error={query.error}
        onRetry={() => void query.refetch()}
        back={{ to: "/repair-quotes", labelKey: "quote.title" }}
      />
    );
  }

  const quote = query.data;
  const actions = quoteActions(quote.status, canWriteQuotes(role));
  const empty = !quoteHasAmount(quote.labour_amount, quote.parts_amount);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-1.5">
        <nav className="flex items-center gap-1.5 text-help text-muted-foreground">
          <Link to="/repair-quotes" className="hover:underline">
            {t("quote.title")}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <span className="font-mono text-foreground">{quote.number}</span>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title">{t("quote.singularNumber", { number: quote.number })}</h1>
          <QuoteStatusChip value={quote.status} />
        </div>
        <p className="text-help text-muted-foreground">
          {quote.customer_name} · {quote.building_name} · {quote.elevator_name}
        </p>
      </div>

      {quote.status === "approved" && quote.fault && (
        <Alert tone="success" title={t("quote.approvedAs", { name: quote.decided_by_name, date: formatDate(quote.decided_at) })}>
          <Link to="/faults/$id" params={{ id: quote.fault }} className="text-primary hover:underline">
            {t("quote.openedFault", { reference: quote.fault_reference ?? "" })}
          </Link>
        </Alert>
      )}
      {quote.status === "rejected" && (
        <Alert tone="warning" title={t("quote.rejectedAs", { name: quote.decided_by_name, date: formatDate(quote.decided_at) })}>
          {quote.reject_reason}
        </Alert>
      )}
      {quote.status === "draft" && empty && <Alert tone="warning" title={t("quote.emptyWarning")} />}

      <section className="flex flex-col gap-2">
        <h2 className="text-label text-muted-foreground">{t("quote.fields.description")}</h2>
        <p className="whitespace-pre-wrap text-body">{quote.description}</p>
        {quote.nonconformity && <p className="text-help text-muted-foreground">{t("quote.fromNonconformity")}</p>}
      </section>

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border-subtle bg-border-subtle sm:grid-cols-3">
        <Fact label={t("quote.fields.labour")}>{formatMoney(quote.labour_amount, quote.currency)}</Fact>
        <Fact label={t("quote.fields.parts")}>{formatMoney(quote.parts_amount, quote.currency)}</Fact>
        <Fact label={t("quote.fields.subtotal")}>{formatMoney(quote.subtotal, quote.currency)}</Fact>
        <Fact label={t("quote.fields.vat", { rate: formatPercent(quote.vat_rate) })}>
          {formatMoney(quote.vat_amount, quote.currency)}
        </Fact>
        <Fact label={t("quote.fields.total")}>
          <span className="font-semibold">{formatMoney(quote.total, quote.currency)}</span>
        </Fact>
        <Fact label={t("quote.fields.validUntil")}>{quote.valid_until ? toDisplay(quote.valid_until) : "—"}</Fact>
        {quote.sent_at && <Fact label={t("quote.fields.sentAt")}>{formatDate(quote.sent_at)}</Fact>}
        {quote.decided_via && (
          <Fact label={t("quote.fields.decidedVia")}>{enumLabel("quote.decidedVia", quote.decided_via)}</Fact>
        )}
      </section>

      {quote.notes && (
        <section className="flex flex-col gap-1">
          <h2 className="text-label text-muted-foreground">{t("quote.fields.notes")}</h2>
          <p className="whitespace-pre-wrap text-help text-muted-foreground">{quote.notes}</p>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {actions.includes("send") && (
          <Button disabled={empty || send.isPending} onClick={() => setDialog("send")}>
            <Send aria-hidden="true" />
            {t("quote.actions.send")}
          </Button>
        )}
        {actions.includes("approve") && (
          <Button onClick={() => setDialog("approve")}>
            <Check aria-hidden="true" />
            {t("quote.actions.approve")}
          </Button>
        )}
        {actions.includes("reject") && (
          <Button variant="secondary" onClick={() => setDialog("reject")}>
            <X aria-hidden="true" />
            {t("quote.actions.reject")}
          </Button>
        )}
        {actions.includes("edit") && (
          <Link
            to="/repair-quotes/$id/edit"
            params={{ id: quote.id }}
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            <Pencil aria-hidden="true" />
            {t("common.edit")}
          </Link>
        )}
        <FileOffer label={t("quote.pdf")} filename={`teklif-${quote.number}.pdf`} fetchFile={() => fetchQuotePdf(quote.id)} canOpen />
        {actions.includes("cancel") && (
          <Button variant="ghost" onClick={() => setDialog("cancel")}>
            {t("quote.actions.cancel")}
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={dialog === "send"}
        title={t("quote.sendTitle", { number: quote.number })}
        body={t("quote.sendBody")}
        confirmLabel={t("quote.actions.send")}
        onConfirm={() => {
          send.mutate(undefined);
          setDialog(null);
        }}
        onCancel={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === "cancel"}
        title={t("quote.cancelTitle", { number: quote.number })}
        body={t("quote.cancelBody")}
        confirmLabel={t("quote.actions.cancel")}
        onConfirm={() => {
          cancel.mutate(undefined);
          setDialog(null);
        }}
        onCancel={() => setDialog(null)}
      />
      {(dialog === "approve" || dialog === "reject") && (
        <DecisionDialog
          kind={dialog}
          quote={quote}
          pending={approve.isPending || reject.isPending}
          onCancel={() => setDialog(null)}
          onSubmit={(name, reason) => {
            const done = { onSuccess: () => setDialog(null) };
            if (dialog === "approve") approve.mutate({ decided_by_name: name, reason: "" }, done);
            else reject.mutate({ decided_by_name: name, reason }, done);
          }}
        />
      )}
    </div>
  );
}

/** Recording the customer's answer from the signed PDF: who answered, and why not. */
function DecisionDialog({
  kind,
  quote,
  pending,
  onCancel,
  onSubmit,
}: {
  kind: "approve" | "reject";
  quote: RepairQuote;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (name: string, reason: string) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const title = kind === "approve" ? t("quote.approveTitle", { number: quote.number }) : t("quote.rejectTitle", { number: quote.number });
  return (
    <Modal open onClose={onCancel} label={title} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) onSubmit(name.trim(), reason.trim());
        }}
      >
        <h2 className="text-cardtitle">{title}</h2>
        <p className="text-body text-muted-foreground">
          {kind === "approve" ? t("quote.approveBody", { total: formatMoney(quote.total, quote.currency) }) : t("quote.rejectBody")}
        </p>
        <Field label={t("quote.fields.decidedBy")} htmlFor="quote-decided-by" required>
          <Input value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} />
        </Field>
        {kind === "reject" && (
          <Field label={t("quote.fields.rejectReason")} htmlFor="quote-reject-reason">
            <Textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={2000} />
          </Field>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={pending || !name.trim()} className="min-w-32">
            {pending ? t("common.saving") : kind === "approve" ? t("quote.actions.approve") : t("quote.actions.reject")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 bg-card p-3">
      <span className="text-help text-muted-foreground">{label}</span>
      <span className="tnum text-body">{children}</span>
    </div>
  );
}
