import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { errorMessage, supportReference } from "@/api/errors";
import {
  portalApproveQuote,
  portalKeys,
  portalQuotePdf,
  portalQuotesQuery,
  portalRejectQuote,
  type PortalRepairQuote,
} from "@/api/portal-queries";
import { toDisplay, todayIso } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { FileOffer } from "@/components/billing/FileOffer";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { QuoteStatusChip } from "@/components/ui/status-chip";
import { toast } from "@/lib/toast";

/**
 * The repair quotes the firm sent this building, newest first. A quote that
 * waits for an answer can be approved or turned down here; the answer is
 * recorded under the manager's name, and an approval sends somebody to do
 * the work. Each quote opens as the same A4 page the firm prints.
 */
export function PortalQuotesScreen() {
  const { t } = useTranslation();
  const quotes = useQuery(portalQuotesQuery());

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-title">{t("portal.quotes.title")}</h1>
        <p className="text-help text-muted-foreground">{t("portal.quotes.intro")}</p>
      </div>

      {quotes.isPending ? (
        <TableSkeleton columns={1} rows={3} />
      ) : quotes.isError ? (
        <ListError
          message={errorMessage(quotes.error, t)}
          reference={supportReference(quotes.error)}
          onRetry={() => void quotes.refetch()}
        />
      ) : quotes.data.results.length === 0 ? (
        <p className="text-help text-subtle">{t("portal.quotes.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {quotes.data.results.map((quote) => (
            <QuoteCard key={quote.id} quote={quote} />
          ))}
        </ul>
      )}
    </>
  );
}

function QuoteCard({ quote }: { quote: PortalRepairQuote }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<"approve" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const expired = Boolean(quote.valid_until && quote.valid_until < todayIso());
  const waiting = quote.status === "sent" && !expired;

  const answer = useMutation({
    mutationFn: (kind: "approve" | "reject") =>
      kind === "approve" ? portalApproveQuote(quote.id) : portalRejectQuote(quote.id, reason.trim()),
    onSuccess: async (_saved, kind) => {
      setDialog(null);
      toast.success(kind === "approve" ? t("portal.quotes.approved") : t("portal.quotes.rejected"));
      await queryClient.invalidateQueries({ queryKey: portalKeys.all });
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-cell font-medium">{quote.number}</span>
            <QuoteStatusChip value={quote.status} />
          </span>
          <span className="text-help text-muted-foreground">
            {quote.building_name} · {quote.elevator_name}
          </span>
        </span>
        <span className="tnum text-cardtitle">{formatMoney(quote.total, quote.currency)}</span>
      </div>
      <p className="whitespace-pre-wrap text-body">{quote.description}</p>
      <p className="tnum text-help text-muted-foreground">
        {t("portal.quotes.breakdown", {
          labour: formatMoney(quote.labour_amount, quote.currency),
          parts: formatMoney(quote.parts_amount, quote.currency),
          vat: formatMoney(quote.vat_amount, quote.currency),
        })}
        {quote.valid_until && ` · ${t("portal.quotes.validUntil", { date: toDisplay(quote.valid_until) })}`}
      </p>
      {quote.status === "sent" && expired && <p className="text-help text-warning">{t("portal.quotes.expired")}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {waiting && (
          <>
            <Button size="sm" onClick={() => setDialog("approve")}>
              <Check aria-hidden="true" />
              {t("portal.quotes.approve")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDialog("reject")}>
              <X aria-hidden="true" />
              {t("portal.quotes.reject")}
            </Button>
          </>
        )}
        <FileOffer
          label={t("portal.quotes.pdf")}
          filename={`teklif-${quote.number}.pdf`}
          fetchFile={() => portalQuotePdf(quote.id)}
          canOpen
        />
      </div>

      <ConfirmDialog
        open={dialog === "approve"}
        title={t("portal.quotes.approveTitle", { number: quote.number })}
        body={t("portal.quotes.approveBody", { total: formatMoney(quote.total, quote.currency) })}
        confirmLabel={t("portal.quotes.approve")}
        onConfirm={() => answer.mutate("approve")}
        onCancel={() => setDialog(null)}
      />
      {dialog === "reject" && (
        <Modal open onClose={() => setDialog(null)} label={t("portal.quotes.rejectTitle", { number: quote.number })} className="max-w-lg">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              answer.mutate("reject");
            }}
          >
            <h2 className="text-cardtitle">{t("portal.quotes.rejectTitle", { number: quote.number })}</h2>
            <Field label={t("portal.quotes.reason")} htmlFor={`reject-${quote.id}`} hint={t("portal.quotes.reasonHint")}>
              <Textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={2000} />
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setDialog(null)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={answer.isPending} className="min-w-32">
                {answer.isPending ? t("common.saving") : t("portal.quotes.reject")}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </li>
  );
}
