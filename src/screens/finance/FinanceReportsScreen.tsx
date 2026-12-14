import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { errorMessage, supportReference } from "@/api/errors";
import {
  agingQuery,
  dayEndQuery,
  downloadReport,
  maintenanceMatrixQuery,
  staffCollectionsQuery,
  type FlowLine,
  type MatrixMark,
  type ReportKind,
  type ReportParams,
} from "@/api/finance-report-queries";
import { todayIso } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { canReadLedger } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import type { Role } from "@/components/layout/nav-config";

type Tab = "day-end" | "aging" | "staff-collections" | "maintenance-matrix";

/** The maintenance plan is the office's; the money reports are the ledger's. */
function canReadMatrix(role: Role | null): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "operations" ||
    role === "accountant"
  );
}

/**
 * The reports a firm closes the day and the month with (F8): what came in and
 * went out of each till, who owes since when, what staff collected and still
 * hold, and which lift was maintained in which month.
 */
export function FinanceReportsScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const tabs: Tab[] = [
    ...(canReadLedger(role)
      ? (["day-end", "aging", "staff-collections"] as const)
      : []),
    ...(canReadMatrix(role) ? (["maintenance-matrix"] as const) : []),
  ];
  const [chosen, setChosen] = useState<Tab | null>(null);
  const tab = chosen && tabs.includes(chosen) ? chosen : tabs[0];
  if (!tab) return <PlanRestricted titleKey="ledger.restricted" />;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6">
      <h1 className="text-title">{t("financeReports.title")}</h1>
      <Segmented
        name="report"
        label={t("financeReports.title")}
        labelHidden
        layout="inline"
        options={tabs.map((value) => ({
          value,
          label: t(`financeReports.tabs.${value}`),
        }))}
        value={tab}
        onChange={setChosen}
      />
      {tab === "day-end" && <DayEndReport />}
      {tab === "aging" && <AgingReport />}
      {tab === "staff-collections" && <StaffReport />}
      {tab === "maintenance-matrix" && <MatrixReport />}
    </div>
  );
}

function CsvButton({
  kind,
  params,
  name,
}: {
  kind: ReportKind;
  params: ReportParams;
  name: string;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadReport(kind, params, name);
        } catch (error) {
          toast.error(errorMessage(error, t));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download aria-hidden="true" />
      {t("financeReports.csv")}
    </Button>
  );
}

function Toolbar({
  children,
  csv,
}: {
  children: React.ReactNode;
  csv: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-end gap-3">{children}</div>
      {csv}
    </div>
  );
}

function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useTranslation();
  return (
    <ListError
      message={errorMessage(error, t)}
      reference={supportReference(error)}
      onRetry={retry}
    />
  );
}

function Empty() {
  const { t } = useTranslation();
  return <p className="text-help text-subtle">{t("financeReports.empty")}</p>;
}

// Day-end ---------------------------------------------------------------------------

function DayEndReport() {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayIso());
  const report = useQuery(dayEndQuery(date, Boolean(date)));
  return (
    <section className="flex flex-col gap-3">
      <Toolbar
        csv={
          <CsvButton
            kind="day-end"
            params={{ date }}
            name={`gun-sonu-${date}.csv`}
          />
        }
      >
        <Field label={t("financeReports.date")} htmlFor="day-end-date">
          <Input
            type="date"
            value={date}
            max={todayIso()}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
      </Toolbar>
      {report.isPending ? (
        <TableSkeleton columns={4} rows={4} />
      ) : report.isError ? (
        <Failure error={report.error} retry={() => void report.refetch()} />
      ) : report.data.length === 0 ? (
        <Empty />
      ) : (
        report.data.map((block) => (
          <div
            key={block.currency}
            className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-card p-3"
          >
            <div className="flex flex-wrap gap-6">
              <Figure
                label={t("financeReports.moneyIn")}
                value={formatMoney(block.money_in, block.currency)}
              />
              <Figure
                label={t("financeReports.moneyOut")}
                value={formatMoney(block.money_out, block.currency)}
              />
              <Figure
                label={t("financeReports.net")}
                value={formatMoney(block.net, block.currency)}
              />
            </div>
            <FlowTable
              title={t("financeReports.byCash")}
              lines={block.cash_accounts}
              currency={block.currency}
            />
            <FlowTable
              title={t("financeReports.byUser")}
              lines={block.users}
              currency={block.currency}
            />
          </div>
        ))
      )}
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex flex-col">
      <span className="text-help text-muted-foreground">{label}</span>
      <span className="tnum text-cardtitle">{value}</span>
    </span>
  );
}

function FlowTable({
  title,
  lines,
  currency,
}: {
  title: string;
  lines: FlowLine[];
  currency: string;
}) {
  const { t } = useTranslation();
  if (lines.length === 0) return null;
  return (
    <table className="w-full text-cell">
      <caption className="pb-1 text-left text-label">{title}</caption>
      <thead className="text-left text-help text-muted-foreground">
        <tr>
          <th className="p-1.5">{t("financeReports.name")}</th>
          <th className="p-1.5 text-right">{t("financeReports.moneyIn")}</th>
          <th className="p-1.5 text-right">{t("financeReports.moneyOut")}</th>
          <th className="p-1.5 text-right">{t("financeReports.net")}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr
            key={line.id ?? line.name}
            className="border-t border-border-subtle"
          >
            <td className="p-1.5">{line.name}</td>
            <td className="tnum p-1.5 text-right">
              {formatMoney(line.money_in, currency)}
            </td>
            <td className="tnum p-1.5 text-right">
              {formatMoney(line.money_out, currency)}
            </td>
            <td className="tnum p-1.5 text-right">
              {formatMoney(line.net, currency)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Aging -----------------------------------------------------------------------------

const BUCKETS = [
  "days_0_30",
  "days_31_60",
  "days_61_90",
  "days_90_plus",
] as const;

function AgingReport() {
  const { t } = useTranslation();
  const [asOf, setAsOf] = useState(todayIso());
  const report = useQuery(agingQuery(asOf, Boolean(asOf)));
  return (
    <section className="flex flex-col gap-3">
      <Toolbar
        csv={
          <CsvButton
            kind="aging"
            params={{ as_of: asOf }}
            name={`alacak-yaslandirma-${asOf}.csv`}
          />
        }
      >
        <Field label={t("financeReports.asOf")} htmlFor="aging-as-of">
          <Input
            type="date"
            value={asOf}
            max={todayIso()}
            onChange={(event) => setAsOf(event.target.value)}
          />
        </Field>
      </Toolbar>
      {report.isPending ? (
        <TableSkeleton columns={6} rows={5} />
      ) : report.isError ? (
        <Failure error={report.error} retry={() => void report.refetch()} />
      ) : report.data.length === 0 ? (
        <Empty />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-card">
          <table className="w-full text-cell">
            <thead className="text-left text-help text-muted-foreground">
              <tr>
                <th className="p-2">{t("financeReports.customer")}</th>
                {BUCKETS.map((bucket) => (
                  <th key={bucket} className="p-2 text-right">
                    {t(`financeReports.buckets.${bucket}`)}
                  </th>
                ))}
                <th className="p-2 text-right">
                  {t("financeReports.balance")}
                </th>
              </tr>
            </thead>
            <tbody>
              {report.data.map((row) => (
                <tr key={row.account} className="border-t border-border-subtle">
                  <td className="p-2">{row.name}</td>
                  {BUCKETS.map((bucket) => (
                    <td
                      key={bucket}
                      className={
                        bucket === "days_90_plus" &&
                        Number(row.buckets[bucket]) > 0
                          ? "tnum p-2 text-right text-destructive"
                          : "tnum p-2 text-right"
                      }
                    >
                      {Number(row.buckets[bucket]) === 0
                        ? "—"
                        : formatMoney(row.buckets[bucket], row.currency)}
                    </td>
                  ))}
                  <td className="tnum p-2 text-right font-medium">
                    {formatMoney(row.balance, row.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Staff collections -------------------------------------------------------------------

function StaffReport() {
  const { t } = useTranslation();
  const [start, setStart] = useState(`${todayIso().slice(0, 7)}-01`);
  const [end, setEnd] = useState(todayIso());
  const valid = Boolean(start && end && start <= end);
  const report = useQuery(staffCollectionsQuery(start, end, valid));
  return (
    <section className="flex flex-col gap-3">
      <Toolbar
        csv={
          <CsvButton
            kind="staff-collections"
            params={{ start, end }}
            name={`personel-tahsilat-${start}-${end}.csv`}
          />
        }
      >
        <Field label={t("financeReports.start")} htmlFor="staff-start">
          <Input
            type="date"
            value={start}
            max={end}
            onChange={(event) => setStart(event.target.value)}
          />
        </Field>
        <Field label={t("financeReports.end")} htmlFor="staff-end">
          <Input
            type="date"
            value={end}
            min={start}
            max={todayIso()}
            onChange={(event) => setEnd(event.target.value)}
          />
        </Field>
      </Toolbar>
      {!valid ? null : report.isPending ? (
        <TableSkeleton columns={4} rows={4} />
      ) : report.isError ? (
        <Failure error={report.error} retry={() => void report.refetch()} />
      ) : report.data.length === 0 ? (
        <Empty />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-card">
          <table className="w-full text-cell">
            <thead className="text-left text-help text-muted-foreground">
              <tr>
                <th className="p-2">{t("financeReports.staff")}</th>
                <th className="p-2 text-right">
                  {t("financeReports.collected")}
                </th>
                <th className="p-2 text-right">
                  {t("financeReports.handedOver")}
                </th>
                <th className="p-2 text-right">
                  {t("financeReports.inPocket")}
                </th>
              </tr>
            </thead>
            <tbody>
              {report.data.map((row) => (
                <tr
                  key={`${row.user ?? "none"}-${row.currency}`}
                  className="border-t border-border-subtle"
                >
                  <td className="p-2">{row.name}</td>
                  <td className="tnum p-2 text-right">
                    {formatMoney(row.collected, row.currency)}
                  </td>
                  <td className="tnum p-2 text-right">
                    {formatMoney(row.handed_over, row.currency)}
                  </td>
                  <td
                    className={
                      Number(row.in_pocket) > 0
                        ? "tnum p-2 text-right font-medium text-warning"
                        : "tnum p-2 text-right"
                    }
                  >
                    {formatMoney(row.in_pocket, row.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Maintenance matrix ------------------------------------------------------------------

const MARKS: Record<MatrixMark, { symbol: string; className: string }> = {
  done: { symbol: "✓", className: "text-success" },
  missed: { symbol: "✗", className: "text-destructive" },
  planned: { symbol: "•", className: "text-muted-foreground" },
  cancelled: { symbol: "–", className: "text-subtle" },
};

function MatrixReport() {
  const { t, i18n } = useTranslation();
  const [year, setYear] = useState(Number(todayIso().slice(0, 4)));
  const report = useQuery(maintenanceMatrixQuery(year));
  const months = Array.from(
    { length: 12 },
    (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`,
  );
  const monthName = (key: string) =>
    new Date(`${key}-01T00:00:00`).toLocaleDateString(i18n.language, {
      month: "short",
    });
  return (
    <section className="flex flex-col gap-3">
      <Toolbar
        csv={
          <CsvButton
            kind="maintenance-matrix"
            params={{ year }}
            name={`bakim-cizelgesi-${year}.csv`}
          />
        }
      >
        <Field label={t("financeReports.year")} htmlFor="matrix-year">
          <Input
            type="number"
            min={2000}
            max={2100}
            value={year}
            onChange={(event) => setYear(Number(event.target.value) || year)}
            className="w-28"
          />
        </Field>
      </Toolbar>
      <p className="text-help text-muted-foreground">
        {(Object.keys(MARKS) as MatrixMark[])
          .map(
            (mark) =>
              `${MARKS[mark].symbol} ${t(`financeReports.marks.${mark}`)}`,
          )
          .join(" · ")}
      </p>
      {report.isPending ? (
        <TableSkeleton columns={6} rows={6} />
      ) : report.isError ? (
        <Failure error={report.error} retry={() => void report.refetch()} />
      ) : report.data.length === 0 ? (
        <Empty />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-card">
          <table className="w-full text-cell">
            <thead className="text-left text-help text-muted-foreground">
              <tr>
                <th className="p-2">{t("financeReports.elevator")}</th>
                {months.map((key) => (
                  <th key={key} className="p-1 text-center">
                    {monthName(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.data.map((row) => (
                <tr
                  key={row.elevator}
                  className="border-t border-border-subtle"
                >
                  <td className="p-2">
                    <span className="flex flex-col">
                      <span>{row.elevator_name}</span>
                      <span className="text-help text-muted-foreground">
                        {row.building_name} · {row.customer_name}
                      </span>
                    </span>
                  </td>
                  {months.map((key) => {
                    const mark = row.months[key];
                    return (
                      <td
                        key={key}
                        className={`p-1 text-center ${mark ? MARKS[mark].className : ""}`}
                        title={
                          mark ? t(`financeReports.marks.${mark}`) : undefined
                        }
                      >
                        {mark ? MARKS[mark].symbol : ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
