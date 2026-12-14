import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cashAccountsQuery,
  ledgerAccountsQuery,
  ledgerKeys,
  ledgerSettingsQuery,
  openingBalancesQuery,
  updateLedgerSettings,
} from "@/api/ledger-queries";
import { errorMessage } from "@/api/errors";
import { toDisplay, todayIso } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { parseMoneyInput } from "@/lib/money";
import { enumLabel } from "@/lib/i18n";
import { canAdminLedger } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { MoneyDialog } from "@/components/ledger/MoneyDialog";
import { DetailSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Input } from "@/components/ui/field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Segmented } from "@/components/ui/segmented";

/**
 * The books themselves, the owner's and the accountant's: the date through
 * which the months are closed, and the balances the firm starts with on the
 * day it begins keeping its ledger here — each account and each till, once.
 */
export function LedgerSettingsScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canAdminLedger(role);
  const queryClient = useQueryClient();
  const settings = useQuery({ ...ledgerSettingsQuery(), enabled: allowed });
  const openings = useQuery({ ...openingBalancesQuery(), enabled: allowed });
  const accounts = useQuery({ ...ledgerAccountsQuery({ is_active: "true", page_size: 100 }), enabled: allowed });
  const cash = useQuery({ ...cashAccountsQuery(), enabled: allowed });
  const [closed, setClosed] = useState<string | null>(null);
  const [side, setSide] = useState<"account" | "cash">("account");
  const [picked, setPicked] = useState("");
  const [opening, setOpening] = useState(false);
  const [limit, setLimit] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: { closed_through?: string | null; field_collection_limit?: string | null }) =>
      updateLedgerSettings(body),
    onSuccess: async () => {
      toast.success(t("ledger.settings.saved"));
      setClosed(null);
      await queryClient.invalidateQueries({ queryKey: ledgerKeys.settings });
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  if (!allowed) return <PlanRestricted titleKey="ledger.restricted" />;
  if (settings.isPending) return <DetailSkeleton />;

  const current = settings.data?.closed_through ?? "";
  const currentLimit = settings.data?.field_collection_limit ?? null;
  const value = closed ?? current;
  const accountRows = accounts.data?.results ?? [];
  const cashRows = (cash.data?.results ?? []).filter((one) => one.is_active);
  const pickedAccount = accountRows.find((one) => one.id === picked);
  const pickedCash = cashRows.find((one) => one.id === picked);
  const withOpening = new Set(
    (openings.data?.results ?? []).filter((one) => !one.cancelled_at).map((one) => one.account ?? one.cash_account),
  );
  const nameOf = (id: string | null) =>
    accountRows.find((one) => one.id === id)?.name ?? cashRows.find((one) => one.id === id)?.name ?? "—";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-6">
      <h1 className="text-title">{t("ledger.settings.title")}</h1>

      <section className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-card p-4">
        <h2 className="text-cardtitle">{t("ledger.settings.closedTitle")}</h2>
        <p className="text-help text-muted-foreground">{t("ledger.settings.closedIntro")}</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("ledger.settings.closedThrough")} htmlFor="closed-through" bindChild={false}>
            <DatePicker id="closed-through" value={value} onChange={setClosed} max={todayIso()} className="w-44" />
          </Field>
          <Button disabled={save.isPending || value === current} onClick={() => save.mutate({ closed_through: value || null })}>
            {t("common.save")}
          </Button>
          {current && (
            <Button variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ closed_through: null })}>
              {t("ledger.settings.reopen")}
            </Button>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-card p-4">
        <h2 className="text-cardtitle">{t("ledger.settings.limitTitle")}</h2>
        <p className="text-help text-muted-foreground">{t("ledger.settings.limitIntro")}</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("ledger.settings.limit")} htmlFor="field-limit" hint={t("ledger.settings.limitHint")}>
            <Input
              inputMode="decimal"
              className="w-44"
              value={limit ?? (currentLimit ? currentLimit.replace(".", ",") : "")}
              onChange={(event) => setLimit(event.target.value)}
            />
          </Field>
          <Button
            disabled={save.isPending || limit === null}
            onClick={() => {
              const parsed = limit ? parseMoneyInput(limit) : null;
              if (limit && (!parsed || Number(parsed) <= 0)) {
                toast.error(t("ledger.dialog.amountInvalid"));
                return;
              }
              save.mutate({ field_collection_limit: parsed }, { onSuccess: () => setLimit(null) });
            }}
          >
            {t("common.save")}
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-card p-4">
        <h2 className="text-cardtitle">{t("ledger.settings.openingTitle")}</h2>
        <p className="text-help text-muted-foreground">{t("ledger.settings.openingIntro")}</p>
        <Segmented
          name="opening-side"
          label={t("ledger.settings.openingFor")}
          options={[
            { value: "account", label: t("ledger.settings.forAccount") },
            { value: "cash", label: t("ledger.settings.forCash") },
          ]}
          value={side}
          onChange={(next) => {
            setSide(next);
            setPicked("");
          }}
        />
        <div className="flex flex-wrap items-end gap-2">
          <Field label={side === "account" ? t("ledger.fields.account") : t("ledger.fields.cashAccount")} htmlFor="opening-target" bindChild={false} className="min-w-64 flex-1">
            <SearchableSelect
              id="opening-target"
              value={picked}
              onChange={setPicked}
              placeholder={side === "account" ? t("ledger.fields.pickAccount") : t("ledger.fields.pickCash")}
              options={(side === "account" ? accountRows : cashRows)
                .filter((one) => !withOpening.has(one.id))
                .map((one) => ({
                  value: one.id,
                  label: one.name,
                  hint: side === "account" ? enumLabel("ledger.kind", (one as { kind: string }).kind) : enumLabel("ledger.cashKind", (one as { kind: string }).kind),
                }))}
            />
          </Field>
          <Button disabled={!picked} onClick={() => setOpening(true)}>
            {t("ledger.settings.enterOpening")}
          </Button>
        </div>

        {(openings.data?.results ?? []).length > 0 && (
          <ul className="flex flex-col divide-y divide-border-subtle text-cell">
            {(openings.data?.results ?? []).map((one) => (
              <li key={one.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className={one.cancelled_at ? "text-muted-foreground line-through" : ""}>
                  {nameOf(one.account ?? one.cash_account)}
                </span>
                <span className="tnum text-help text-muted-foreground">
                  {toDisplay(one.date)} · {t(`ledger.direction.${one.cash_account ? `cash_${one.direction}` : one.direction}`)} ·{" "}
                  {formatMoney(one.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {opening && (pickedAccount || pickedCash) && (
        <MoneyDialog
          kind="opening"
          account={pickedAccount ? { id: pickedAccount.id, name: pickedAccount.name, currency: pickedAccount.currency } : undefined}
          cash={pickedCash ? { id: pickedCash.id, name: pickedCash.name, currency: pickedCash.currency } : undefined}
          onClose={() => {
            setOpening(false);
            setPicked("");
          }}
        />
      )}
    </div>
  );
}
