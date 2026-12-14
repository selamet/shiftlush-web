import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, ChevronRight, Plus } from "lucide-react";
import {
  cashAccountsQuery,
  cashMovementsQuery,
  createCashAccount,
  ledgerKeys,
  updateCashAccount,
  type CashAccount,
  type CashAccountItem,
} from "@/api/ledger-queries";
import { errorMessage, supportReference } from "@/api/errors";
import { toDisplay } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { useSubmit } from "@/lib/form";
import { enumLabel } from "@/lib/i18n";
import { canAdminLedger, canReadLedger } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { MoneyDialog } from "@/components/ledger/MoneyDialog";
import { DetailError, DetailSkeleton, ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { StatusChip } from "@/components/ui/status-chip";

const KINDS = ["cash", "bank", "card"] as const;

function hasBalance(item: CashAccountItem): item is CashAccount {
  return "balance" in item;
}

/**
 * Kasa & Banka: every till, bank account and card terminal with its balance.
 * Each opens its movements; a transfer between cash accounts moves money between two
 * of them (the till into the bank), which is the owner's and accountant's.
 */
export function CashAccountsScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canReadLedger(role);
  const admin = canAdminLedger(role);
  const accounts = useQuery({ ...cashAccountsQuery(), enabled: allowed });
  const [editing, setEditing] = useState<CashAccount | "new" | null>(null);
  const [moving, setMoving] = useState<CashAccount | null>(null);

  if (!allowed) return <PlanRestricted titleKey="ledger.restricted" />;

  const rows = (accounts.data?.results ?? []).filter(hasBalance);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title">{t("ledger.cash.title")}</h1>
          <p className="text-help text-muted-foreground">{t("ledger.cash.intro")}</p>
        </div>
        {admin && (
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            {t("ledger.cash.add")}
          </Button>
        )}
      </div>

      {accounts.isPending ? (
        <TableSkeleton columns={3} rows={3} />
      ) : accounts.isError ? (
        <ListError
          message={errorMessage(accounts.error, t)}
          reference={supportReference(accounts.error)}
          onRetry={() => void accounts.refetch()}
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((one) => (
            <li
              key={one.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-card p-3"
            >
              <Link to="/finance/cash/$id" params={{ id: one.id }} className="flex min-w-0 flex-col gap-0.5 hover:underline">
                <span className="flex items-center gap-2 text-cell font-medium">
                  {one.name}
                  {!one.is_active && <StatusChip weight="recessed">{t("ledger.cash.inactive")}</StatusChip>}
                </span>
                <span className="text-help text-muted-foreground">
                  {enumLabel("ledger.cashKind", one.kind)}
                  {one.iban && ` · ${one.iban}`}
                </span>
              </Link>
              <span className="flex items-center gap-2">
                <span className="tnum text-cardtitle">{formatMoney(one.balance, one.currency)}</span>
                {admin && one.is_active && (
                  <Button size="xs" variant="ghost" onClick={() => setMoving(one)}>
                    <ArrowLeftRight aria-hidden="true" />
                    {t("ledger.actions.cashTransfer")}
                  </Button>
                )}
                {admin && (
                  <Button size="xs" variant="ghost" onClick={() => setEditing(one)}>
                    {t("common.edit")}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {editing && <CashAccountForm record={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {moving && (
        <MoneyDialog
          kind="transfer_cash"
          cash={{ id: moving.id, name: moving.name, currency: moving.currency }}
          onClose={() => setMoving(null)}
        />
      )}
    </div>
  );
}

function CashAccountForm({ record, onClose }: { record?: CashAccount; onClose: () => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<(typeof KINDS)[number]>(record?.kind ?? "cash");
  const [active, setActive] = useState(record?.is_active ?? true);
  const { submit, state } = useSubmit({
    mutationFn: (body: Record<string, unknown>) =>
      record ? updateCashAccount(record.id, body) : createCashAccount(body as never),
    invalidate: [ledgerKeys.all],
    onSuccess: onClose,
  });
  const title = record ? record.name : t("ledger.cash.add");
  return (
    <Modal open onClose={onClose} label={title} className="max-w-md">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          submit({
            kind,
            name: String(form.get("name") ?? "").trim(),
            iban: kind === "bank" ? String(form.get("iban") ?? "").replace(/\s+/g, "") : "",
            is_active: active,
          });
        }}
      >
        <h2 className="text-cardtitle">{title}</h2>
        <Segmented
          name="cash-kind"
          label={t("ledger.fields.cashKind")}
          options={KINDS.map((value) => ({ value, label: enumLabel("ledger.cashKind", value) }))}
          value={kind}
          onChange={setKind}
        />
        <Field label={t("ledger.fields.name")} htmlFor="cash-name" required error={state.fields.name}>
          <Input name="name" required maxLength={120} defaultValue={record?.name ?? ""} />
        </Field>
        {kind === "bank" && (
          <Field label={t("ledger.fields.iban")} htmlFor="cash-iban" error={state.fields.iban}>
            <Input name="iban" maxLength={40} defaultValue={record?.iban ?? ""} />
          </Field>
        )}
        {record && (
          <label className="flex items-center gap-2 text-body">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            {t("ledger.cash.activeLabel")}
          </label>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={state.pending} className="min-w-32">
            {state.pending ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** One cash account's movements, newest first, a page at a time. */
export function CashAccountMovementsScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const { id } = useParams({ strict: false }) as { id: string };
  const allowed = canReadLedger(role);
  const [page, setPage] = useState(1);
  const accounts = useQuery({ ...cashAccountsQuery(), enabled: allowed });
  const movements = useQuery({ ...cashMovementsQuery(id, { page, page_size: 50 }), enabled: allowed });

  if (!allowed) return <PlanRestricted titleKey="ledger.restricted" />;
  if (accounts.isPending) return <DetailSkeleton />;
  const account = accounts.data?.results.find((one) => one.id === id);
  if (accounts.isError || !account || !hasBalance(account)) {
    return (
      <DetailError
        error={accounts.error ?? new Error("missing")}
        onRetry={() => void accounts.refetch()}
        back={{ to: "/finance/cash", labelKey: "ledger.cash.title" }}
      />
    );
  }
  const total = movements.data?.pagination.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 50));

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-col gap-1.5">
        <nav className="flex items-center gap-1.5 text-help text-muted-foreground">
          <Link to="/finance/cash" className="hover:underline">
            {t("ledger.cash.title")}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <span className="text-foreground">{account.name}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-title">{account.name}</h1>
          <span className="tnum text-title">{formatMoney(account.balance, account.currency)}</span>
        </div>
      </div>

      {movements.isPending ? (
        <TableSkeleton columns={4} rows={8} />
      ) : movements.isError ? (
        <ListError message={errorMessage(movements.error, t)} onRetry={() => void movements.refetch()} />
      ) : movements.data.results.length === 0 ? (
        <p className="text-help text-subtle">{t("ledger.cash.noMovements")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle">
          <table className="w-full text-cell">
            <thead className="bg-muted text-help text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">{t("ledger.fields.date")}</th>
                <th className="px-3 py-2 text-left font-medium">{t("ledger.statement.description")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("ledger.cash.in")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("ledger.cash.out")}</th>
              </tr>
            </thead>
            <tbody>
              {movements.data.results.map((row) => (
                <tr key={row.id} className="border-t border-border-subtle">
                  <td className="px-3 py-2 tnum whitespace-nowrap">{toDisplay(row.date)}</td>
                  <td className="px-3 py-2">
                    {row.description || enumLabel("ledger.source", row.source)}
                    {row.account && (
                      <Link to="/finance/accounts/$id" params={{ id: row.account }} className="ml-2 text-help text-primary hover:underline">
                        {t("ledger.cash.openAccount")}
                      </Link>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tnum">{row.cash_direction === "in" ? formatMoney(row.amount, row.currency) : ""}</td>
                  <td className="px-3 py-2 text-right tnum">{row.cash_direction === "out" ? formatMoney(row.amount, row.currency) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-help">
          <Button size="xs" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("ledger.cash.newer")}
          </Button>
          <span className="tnum">
            {page} / {pages}
          </span>
          <Button size="xs" variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {t("ledger.cash.older")}
          </Button>
        </div>
      )}
    </div>
  );
}

