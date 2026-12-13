import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { quoteListQuery, type RepairQuote } from "@/api/queries";
import { errorMessage, supportReference } from "@/api/errors";
import { toDisplay } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useListSearch } from "@/lib/list-search";
import { canReadQuotes } from "@/lib/quotes";
import { quoteFilters as filters } from "@/screens/list-searches";
import { ListPage, Stacked, type ListColumn } from "@/components/list/ListPage";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { QuoteStatusChip } from "@/components/ui/status-chip";

/**
 * The firm's repair quotes, newest first. A quote is started from the defect
 * it fixes — an inspection's nonconformity, on the lift's inspection history —
 * so there is no "new" button here: a quote without its lift would be the
 * first question the form asks.
 */
export function RepairQuoteListScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canReadQuotes(role);
  const list = useListSearch(filters);
  const query = useQuery({ ...quoteListQuery(list.params), enabled: allowed });

  if (!allowed) return <PlanRestricted titleKey="quote.restricted" />;

  const columns: ListColumn<RepairQuote>[] = [
    {
      key: "quote.fields.number",
      sticky: true,
      cell: (row) => (
        <Link to="/repair-quotes/$id" params={{ id: row.id }} className="hover:underline">
          <Stacked
            primary={<span className="font-mono">{row.number}</span>}
            secondary={`${row.building_name} · ${row.elevator_name}`}
          />
        </Link>
      ),
    },
    { key: "quote.fields.customer", cell: (row) => row.customer_name },
    { key: "quote.fields.status", cell: (row) => <QuoteStatusChip value={row.status} /> },
    {
      key: "quote.fields.validUntil",
      hideOnMobile: true,
      cell: (row) =>
        row.valid_until ? <span className="tnum">{toDisplay(row.valid_until)}</span> : <span className="text-subtle">—</span>,
    },
    {
      key: "quote.fields.total",
      numeric: true,
      cell: (row) => <span className="tnum whitespace-nowrap">{formatMoney(row.total, row.currency)}</span>,
    },
  ];

  return (
    <ListPage
      breadcrumbKey="nav.groups.commercial"
      titleKey="quote.title"
      state={list}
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
      emptyTitleKey="quote.empty"
      headerExtra={<p className="text-help text-muted-foreground">{t("quote.listHint")}</p>}
    />
  );
}
