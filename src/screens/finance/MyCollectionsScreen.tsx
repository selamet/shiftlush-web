import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { fetchReceipt, fieldCollectionsQuery, pocketQuery } from "@/api/ledger-queries";
import { errorMessage, supportReference } from "@/api/errors";
import { toDisplay } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { enumLabel } from "@/lib/i18n";
import { canCollectInField } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { FileOffer } from "@/components/billing/FileOffer";
import { PrintSlipButton } from "@/components/printing/PrintSlipButton";
import { receiptSlip } from "@/lib/slip-documents";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";

const PAGE_SIZE = 25;

/**
 * The technician's own collections (F1): what the technician holds right now, what they took
 * today, and every collection they recorded with its receipt. Cash stays in
 * the pocket until the office takes it back.
 */
export function MyCollectionsScreen() {
  const { t } = useTranslation();
  const { role, userId, companyName } = useSession();
  const allowed = canCollectInField(role);
  const [page, setPage] = useState(1);
  const pocket = useQuery({ ...pocketQuery(), enabled: allowed });
  // Filtered to the caller even for an owner, who could read everyone's: this screen is "mine".
  const list = useQuery({
    ...fieldCollectionsQuery({ page, page_size: PAGE_SIZE, collected_by: userId ?? "" }),
    enabled: allowed && Boolean(userId),
  });

  if (!allowed) return <PlanRestricted titleKey="fieldCollection.restricted" />;

  const rows = list.data?.results ?? [];
  const pages = list.data?.pagination.total_pages ?? 1;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-title">{t("fieldCollection.mine")}</h1>
        <p className="text-help text-muted-foreground">{t("fieldCollection.mineIntro")}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-card p-4">
          <span className="text-help text-muted-foreground">{t("fieldCollection.inPocket")}</span>
          <span className="text-title tnum">{formatMoney(pocket.data?.balance ?? "0.00", "TRY")}</span>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-card p-4">
          <span className="text-help text-muted-foreground">
            {t("fieldCollection.today", { count: pocket.data?.today_count ?? 0 })}
          </span>
          <span className="text-title tnum">{formatMoney(pocket.data?.today_total ?? "0.00", "TRY")}</span>
        </div>
      </div>

      {list.isPending ? (
        <TableSkeleton columns={2} rows={4} />
      ) : list.isError ? (
        <ListError
          message={errorMessage(list.error, t)}
          reference={supportReference(list.error)}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-subtle p-6 text-center text-body text-muted-foreground">
          {t("fieldCollection.empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border-subtle bg-card">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-col leading-tight">
                <span className="text-cardtitle">{row.customer_name}</span>
                <span className="tnum text-help text-muted-foreground">
                  {row.number} · {toDisplay(row.date)} · {enumLabel("ledger.method", row.method)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {row.cancelled_at && <StatusChip weight="recessed">{t("fieldCollection.cancelled")}</StatusChip>}
                <span className={row.cancelled_at ? "tnum text-muted-foreground line-through" : "tnum font-medium"}>
                  {formatMoney(row.amount, row.currency)}
                </span>
                <FileOffer
                  label={t("fieldCollection.receipt")}
                  filename={`makbuz-${row.number}.pdf`}
                  fetchFile={() => fetchReceipt(row.id)}
                  canOpen
                />
                <PrintSlipButton
                  label={t("printing.receipt")}
                  build={async () => receiptSlip({ t, companyName: companyName ?? "" }, row)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <div className="flex justify-between">
          <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("ledger.cash.newer")}
          </Button>
          <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {t("ledger.cash.older")}
          </Button>
        </div>
      )}
    </div>
  );
}
