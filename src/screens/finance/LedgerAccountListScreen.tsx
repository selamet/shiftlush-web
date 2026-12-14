import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ledgerAccountsQuery, type LedgerAccount } from "@/api/ledger-queries";
import { errorMessage, supportReference } from "@/api/errors";
import { formatMoney } from "@/lib/format";
import { enumLabel } from "@/lib/i18n";
import { absAmount, balanceSide, canReadLedger } from "@/lib/ledger";
import { useListSearch } from "@/lib/list-search";
import { useSession } from "@/lib/session";
import { ledgerAccountFilters as filters } from "@/screens/list-searches";
import { ListPage, Stacked, type ListColumn } from "@/components/list/ListPage";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { BalanceText } from "@/components/ledger/BalanceText";

/**
 * Every party's account (cari): customers, suppliers and staff, each with its
 * balance. The totals above the table are the API's, over the whole filter,
 * not this page: receivables, payables and the net.
 */
export function LedgerAccountListScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canReadLedger(role);
  const list = useListSearch(filters);
  const query = useQuery({ ...ledgerAccountsQuery(list.params), enabled: allowed });

  if (!allowed) return <PlanRestricted titleKey="ledger.restricted" />;

  const totals = query.data?.totals;
  const columns: ListColumn<LedgerAccount>[] = [
    {
      key: "ledger.fields.name",
      sticky: true,
      cell: (row) => (
        <Link to="/finance/accounts/$id" params={{ id: row.id }} className="hover:underline">
          <Stacked primary={row.name} secondary={enumLabel("ledger.kind", row.kind)} />
        </Link>
      ),
    },
    {
      key: "ledger.fields.side",
      hideOnMobile: true,
      cell: (row) => <span className="text-muted-foreground">{t(`ledger.side.${balanceSide(row.balance)}`)}</span>,
    },
    {
      key: "ledger.fields.balance",
      numeric: true,
      cell: (row) => <BalanceText balance={row.balance} currency={row.currency} />,
    },
  ];

  return (
    <ListPage
      breadcrumbKey="nav.groups.finance"
      titleKey="ledger.accounts.title"
      state={list}
      searchable
      filters={filters}
      columns={columns}
      rows={query.data?.results ?? []}
      rowKey={(row) => row.id}
      total={query.data?.pagination.total ?? 0}
      loading={query.isPending}
      error={
        query.isError
          ? {
              message: errorMessage(query.error, t),
              reference: supportReference(query.error),
              onRetry: () => void query.refetch(),
            }
          : undefined
      }
      emptyTitleKey="ledger.accounts.empty"
      headerExtra={
        totals && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Total label={t("ledger.totals.receivables")} value={formatMoney(totals.receivables)} />
            <Total label={t("ledger.totals.payables")} value={formatMoney(totals.payables)} />
            <Total
              label={t("ledger.totals.net")}
              value={`${formatMoney(absAmount(totals.net))} ${t(`ledger.side.${balanceSide(totals.net)}`)}`}
            />
          </div>
        )
      }
    />
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border-subtle bg-card p-3">
      <span className="text-help text-muted-foreground">{label}</span>
      <span className="tnum text-cardtitle">{value}</span>
    </div>
  );
}
