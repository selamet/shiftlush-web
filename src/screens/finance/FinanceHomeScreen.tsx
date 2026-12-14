import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { financeSummaryQuery, type FinancePeriod } from "@/api/ledger-queries";
import { errorMessage, supportReference } from "@/api/errors";
import { toDisplay } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { enumLabel } from "@/lib/i18n";
import { canAdminLedger, canReadLedger } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Segmented } from "@/components/ui/segmented";

const PERIODS: FinancePeriod[] = ["today", "yesterday", "week", "month"];

/**
 * The section's home: what the firm is owed and owes today, what each till
 * and bank holds, and the money that came in and went out over the period
 * picked. Per currency, since nothing is converted.
 */
export function FinanceHomeScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canReadLedger(role);
  const [period, setPeriod] = useState<FinancePeriod>("today");
  const summary = useQuery({ ...financeSummaryQuery(period), enabled: allowed });

  if (!allowed) return <PlanRestricted titleKey="ledger.restricted" />;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title">{t("finance.title")}</h1>
          {summary.data && (
            <p className="tnum text-help text-muted-foreground">
              {summary.data.date_from === summary.data.date_to
                ? toDisplay(summary.data.date_from)
                : `${toDisplay(summary.data.date_from)} – ${toDisplay(summary.data.date_to)}`}
            </p>
          )}
        </div>
        <Segmented
          name="period"
          label={t("finance.period")}
          labelHidden
          layout="inline"
          options={PERIODS.map((value) => ({ value, label: t(`finance.periods.${value}`) }))}
          value={period}
          onChange={setPeriod}
        />
      </div>

      {summary.isPending ? (
        <TableSkeleton columns={3} rows={4} />
      ) : summary.isError ? (
        <ListError
          message={errorMessage(summary.error, t)}
          reference={supportReference(summary.error)}
          onRetry={() => void summary.refetch()}
        />
      ) : (
        summary.data.currencies.map((block) => (
          <section key={block.currency} className="flex flex-col gap-3">
            {summary.data.currencies.length > 1 && <h2 className="text-cardtitle">{block.currency}</h2>}
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Tile label={t("ledger.totals.receivables")} value={formatMoney(block.receivables, block.currency)} to="/finance/accounts" />
              <Tile label={t("ledger.totals.payables")} value={formatMoney(block.payables, block.currency)} to="/finance/accounts" />
              <Tile label={t("finance.moneyIn")} value={formatMoney(block.money_in, block.currency)} />
              <Tile label={t("finance.moneyOut")} value={formatMoney(block.money_out, block.currency)} />
            </div>
            <div className="overflow-x-auto rounded-lg border border-border-subtle">
              <table className="w-full text-cell">
                <thead className="bg-muted text-help text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">{t("ledger.fields.cashAccount")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("finance.moneyIn")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("finance.moneyOut")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("finance.balanceToday")}</th>
                  </tr>
                </thead>
                <tbody>
                  {block.cash_accounts.map((line) => (
                    <tr key={line.id} className="border-t border-border-subtle">
                      <td className="px-3 py-2">
                        <Link to="/finance/cash/$id" params={{ id: line.id }} className="hover:underline">
                          {line.name}
                        </Link>
                        <span className="ml-2 text-help text-muted-foreground">{enumLabel("ledger.cashKind", line.kind)}</span>
                      </td>
                      <td className="px-3 py-2 text-right tnum">{formatMoney(line.money_in, block.currency)}</td>
                      <td className="px-3 py-2 text-right tnum">{formatMoney(line.money_out, block.currency)}</td>
                      <td className="px-3 py-2 text-right tnum font-medium">{formatMoney(line.balance, block.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}

      {canAdminLedger(role) && (
        <Link to="/finance/settings" className="text-help text-primary hover:underline">
          {t("finance.settingsLink")}
        </Link>
      )}
    </div>
  );
}

function Tile({ label, value, to }: { label: string; value: string; to?: string }) {
  const body = (
    <>
      <span className="text-help text-muted-foreground">{label}</span>
      <span className="tnum text-cardtitle">{value}</span>
    </>
  );
  const className = "flex flex-col gap-0.5 rounded-lg border border-border-subtle bg-card p-3";
  return to ? (
    <Link to={to} className={`${className} hover:border-border-strong`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}
