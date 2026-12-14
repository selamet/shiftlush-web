import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, ChevronRight, HandCoins, Mail, NotebookPen, Send } from "lucide-react";
import {
  cancelDocument,
  cancellableDocument,
  fetchStatementCsv,
  fetchStatementPdf,
  ledgerAccountQuery,
  ledgerKeys,
  sendStatement,
  statementQuery,
  type StatementRow,
} from "@/api/ledger-queries";
import { invoiceKeys } from "@/api/queries";
import { errorMessage } from "@/api/errors";
import { toDisplay, todayIso } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { enumLabel } from "@/lib/i18n";
import { canAdminLedger, canReadLedger, canRecordMoney, defaultStatementRange } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { FileOffer } from "@/components/billing/FileOffer";
import { BalanceText } from "@/components/ledger/BalanceText";
import { MoneyDialog, type MoneyKind } from "@/components/ledger/MoneyDialog";
import { DetailError, DetailSkeleton, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";

/**
 * One account (cari): the balance, large, and what can be done about it; then
 * its statement for a date range, with a running balance, as PDF and CSV, and
 * for a customer, e-mailed to the contacts who receive reports. A row that
 * came from a document can cancel that document, which posts its reversal.
 */
export function LedgerAccountDetailScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const { id } = useParams({ strict: false }) as { id: string };
  const allowed = canReadLedger(role);
  const account = useQuery({ ...ledgerAccountQuery(id), enabled: allowed });
  const [range, setRange] = useState(defaultStatementRange);
  const statement = useQuery({ ...statementQuery(id, range.start, range.end), enabled: allowed });
  const [dialog, setDialog] = useState<MoneyKind | null>(null);
  const [cancelling, setCancelling] = useState<StatementRow | null>(null);
  const queryClient = useQueryClient();

  const send = useMutation({
    mutationFn: () => sendStatement(id, range.start, range.end),
    onSuccess: (sent) => toast.success(t("ledger.statement.sent", { count: sent.recipients.length })),
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  const cancel = useMutation({
    mutationFn: (row: StatementRow) => cancelDocument(row.document_type, row.document_id ?? ""),
    onSuccess: async () => {
      setCancelling(null);
      toast.success(t("ledger.statement.cancelled"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ledgerKeys.all }),
        queryClient.invalidateQueries({ queryKey: invoiceKeys.all }),
      ]);
    },
    onError: (error) => {
      setCancelling(null);
      toast.error(errorMessage(error, t));
    },
  });

  if (!allowed) return <PlanRestricted titleKey="ledger.restricted" />;
  if (account.isPending) return <DetailSkeleton />;
  if (account.isError) {
    return (
      <DetailError
        error={account.error}
        onRetry={() => void account.refetch()}
        back={{ to: "/finance/accounts", labelKey: "ledger.accounts.title" }}
      />
    );
  }

  const record = account.data;
  const party = { id: record.id, name: record.name, currency: record.currency };
  const isCustomer = record.kind === "customer";
  const money = canRecordMoney(role);
  const admin = canAdminLedger(role);
  // A cancelled document's reversal carries the same document: nothing left to cancel.
  const reversed = new Set(
    (statement.data?.rows ?? []).filter((row) => row.is_reversal && row.document_id).map((row) => row.document_id),
  );
  const rangeValid = Boolean(range.start && range.end && range.start <= range.end);
  const fileName = `ekstre-${record.name}-${range.start}-${range.end}`.replace(/\s+/g, "-");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-1.5">
        <nav className="flex items-center gap-1.5 text-help text-muted-foreground">
          <Link to="/finance/accounts" className="hover:underline">
            {t("ledger.accounts.title")}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <span className="text-foreground">{record.name}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-title">{record.name}</h1>
            <span className="text-help text-muted-foreground">
              {enumLabel("ledger.kind", record.kind)}
              {record.customer && (
                <>
                  {" · "}
                  <Link to="/customers/$id" params={{ id: record.customer }} className="text-primary hover:underline">
                    {t("ledger.accounts.openCustomer")}
                  </Link>
                </>
              )}
            </span>
          </div>
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-help text-muted-foreground">{t("ledger.fields.balance")}</span>
            <BalanceText balance={record.balance} currency={record.currency} large />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {money && isCustomer && (
          <Button onClick={() => setDialog("collection")}>
            <HandCoins aria-hidden="true" />
            {t("ledger.actions.collection")}
          </Button>
        )}
        {money && !isCustomer && (
          <Button onClick={() => setDialog("payment_out")}>
            <Send aria-hidden="true" />
            {t("ledger.actions.paymentOut")}
          </Button>
        )}
        {admin && (
          <Button variant="secondary" onClick={() => setDialog("manual")}>
            <NotebookPen aria-hidden="true" />
            {t("ledger.actions.manual")}
          </Button>
        )}
        {admin && (
          <Button variant="secondary" onClick={() => setDialog("transfer_account")}>
            <ArrowLeftRight aria-hidden="true" />
            {t("ledger.actions.transfer")}
          </Button>
        )}
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-cardtitle">{t("ledger.statement.title")}</h2>
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t("ledger.statement.start")} htmlFor="statement-start" bindChild={false}>
              <DatePicker
                id="statement-start"
                value={range.start}
                onChange={(start) => setRange((previous) => ({ ...previous, start }))}
                max={todayIso()}
                className="w-40"
              />
            </Field>
            <Field label={t("ledger.statement.end")} htmlFor="statement-end" bindChild={false}>
              <DatePicker
                id="statement-end"
                value={range.end}
                onChange={(end) => setRange((previous) => ({ ...previous, end }))}
                className="w-40"
              />
            </Field>
          </div>
        </div>
        {rangeValid && (
          <div className="flex flex-wrap items-center gap-2">
            <FileOffer label={t("ledger.statement.pdf")} filename={`${fileName}.pdf`} fetchFile={() => fetchStatementPdf(id, range.start, range.end)} canOpen />
            <FileOffer label={t("ledger.statement.csv")} filename={`${fileName}.csv`} fetchFile={() => fetchStatementCsv(id, range.start, range.end)} />
            {isCustomer && (
              <Button variant="ghost" size="sm" disabled={send.isPending} onClick={() => send.mutate()}>
                <Mail aria-hidden="true" />
                {t("ledger.statement.send")}
              </Button>
            )}
          </div>
        )}

        {statement.isPending ? (
          <TableSkeleton columns={5} rows={6} />
        ) : statement.isError ? (
          <p className="text-help text-destructive">{errorMessage(statement.error, t)}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border-subtle">
            <table className="w-full text-cell">
              <thead className="bg-muted text-help text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">{t("ledger.fields.date")}</th>
                  <th className="px-3 py-2 text-left font-medium">{t("ledger.statement.description")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("ledger.statement.debit")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("ledger.statement.credit")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("ledger.fields.balance")}</th>
                  <th className="px-3 py-2" aria-label={t("ledger.statement.actions")} />
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-border-subtle text-muted-foreground">
                  <td className="px-3 py-2 tnum">{toDisplay(statement.data.start ?? range.start)}</td>
                  <td className="px-3 py-2">{t("ledger.statement.opening")}</td>
                  <td />
                  <td />
                  <td className="px-3 py-2 text-right">
                    <BalanceText balance={statement.data.opening} currency={record.currency} />
                  </td>
                  <td />
                </tr>
                {statement.data.rows.map((row) => (
                  <tr key={row.movement_id} className="border-t border-border-subtle">
                    <td className="px-3 py-2 tnum whitespace-nowrap">{toDisplay(row.date)}</td>
                    <td className="px-3 py-2">
                      <span className={row.is_reversal ? "text-muted-foreground line-through decoration-transparent" : ""}>
                        {row.description}
                      </span>
                      {row.document_type === "billing.invoicedraft" && row.document_id && (
                        <Link to="/billing/$id" params={{ id: row.document_id }} className="ml-2 text-help text-primary hover:underline">
                          {t("ledger.statement.openInvoice")}
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tnum">{Number(row.debit) ? formatMoney(row.debit, record.currency) : ""}</td>
                    <td className="px-3 py-2 text-right tnum">{Number(row.credit) ? formatMoney(row.credit, record.currency) : ""}</td>
                    <td className="px-3 py-2 text-right">
                      <BalanceText balance={row.balance} currency={record.currency} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      {!row.is_reversal && row.document_id && !reversed.has(row.document_id) && cancellableDocument(row.document_type) && canCancel(row.document_type, money, admin) && (
                        <Button size="xs" variant="ghost" onClick={() => setCancelling(row)}>
                          {t("ledger.statement.cancel")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-border-strong font-medium">
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2">{t("ledger.statement.closing")}</td>
                  <td className="px-3 py-2 text-right tnum">{formatMoney(statement.data.total_debit, record.currency)}</td>
                  <td className="px-3 py-2 text-right tnum">{formatMoney(statement.data.total_credit, record.currency)}</td>
                  <td className="px-3 py-2 text-right">
                    <BalanceText balance={statement.data.closing} currency={record.currency} />
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
            {statement.data.rows.length === 0 && (
              <p className="border-t border-border-subtle px-3 py-4 text-help text-subtle">{t("ledger.statement.empty")}</p>
            )}
          </div>
        )}
      </section>

      {dialog && <MoneyDialog kind={dialog} account={party} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={Boolean(cancelling)}
        weight="heavy"
        title={t("ledger.statement.cancelTitle")}
        body={cancelling ? t("ledger.statement.cancelBody", { description: cancelling.description }) : ""}
        consequences={
          cancelling
            ? [
                Number(cancelling.debit)
                  ? t("ledger.statement.reverseCredit", { amount: formatMoney(cancelling.debit, record.currency) })
                  : t("ledger.statement.reverseDebit", { amount: formatMoney(cancelling.credit, record.currency) }),
                t("ledger.statement.cancelFinal"),
              ]
            : []
        }
        confirmLabel={t("ledger.statement.cancel")}
        onConfirm={() => cancelling && cancel.mutate(cancelling)}
        onCancel={() => setCancelling(null)}
      />
    </div>
  );
}

/** Collections and payments out are the office's to cancel; the rest are the books'. */
function canCancel(documentType: string, money: boolean, admin: boolean): boolean {
  if (documentType === "ledger.collection" || documentType === "ledger.paymentout") return money;
  return admin;
}
