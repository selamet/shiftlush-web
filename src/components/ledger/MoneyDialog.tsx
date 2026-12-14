import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  cashAccountsQuery,
  createCollection,
  createManualEntry,
  createOpeningBalance,
  createPaymentOut,
  createTransfer,
  ledgerAccountsQuery,
  ledgerKeys,
  openInvoicesQuery,
} from "@/api/ledger-queries";
import { invoiceKeys } from "@/api/queries";
import { todayIso, toDisplay } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { useIdempotencyKey, useSubmit } from "@/lib/form";
import { enumLabel } from "@/lib/i18n";
import { allocate } from "@/lib/ledger";
import { parseMoneyInput } from "@/lib/money";
import { toast } from "@/lib/toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Segmented } from "@/components/ui/segmented";

export type MoneyKind = "collection" | "payment_out" | "manual" | "transfer_account" | "transfer_cash" | "opening";

const METHODS = ["cash", "transfer", "card"] as const;
const DIRECTIONS = ["debit", "credit"] as const;

interface MoneyDialogProps {
  kind: MoneyKind;
  /** The party account the document is for; the "from" side of an account transfer. */
  account?: { id: string; name: string; currency: string };
  /** The cash account an opening balance or a cash transfer starts from. */
  cash?: { id: string; name: string; currency: string };
  /** For a collection from an invoice draft: that draft, and its remainder as the amount. */
  invoice?: { id: string; remaining: string };
  onClose: () => void;
}

/**
 * One dialog for every document that moves money or a balance. Each is created
 * once per dialog (one Idempotency-Key), dated today unless changed, and
 * posts its movements on the server; nothing here computes a balance.
 */
export function MoneyDialog({ kind, account, cash, invoice, onClose }: MoneyDialogProps) {
  const { t } = useTranslation();
  const key = useIdempotencyKey();
  const currency = account?.currency ?? cash?.currency ?? "TRY";

  const needsCash = kind === "collection" || kind === "payment_out" || kind === "transfer_cash";
  const cashAccounts = useQuery({ ...cashAccountsQuery(), enabled: needsCash });
  const counterparties = useQuery({
    ...ledgerAccountsQuery({ is_active: "true", page_size: 100 }),
    enabled: kind === "transfer_account",
  });
  const openInvoices = useQuery({
    ...openInvoicesQuery(account?.id ?? ""),
    enabled: kind === "collection" && Boolean(account) && !invoice,
  });

  const [amount, setAmount] = useState(invoice ? invoice.remaining : "");
  const [date, setDate] = useState(todayIso());
  const [method, setMethod] = useState<(typeof METHODS)[number]>("cash");
  const [direction, setDirection] = useState<(typeof DIRECTIONS)[number]>("debit");
  const [cashAccount, setCashAccount] = useState("");
  const [target, setTarget] = useState("");
  const [note, setNote] = useState("");
  const [applyToInvoices, setApplyToInvoices] = useState(true);
  const [amountError, setAmountError] = useState("");

  const { submit, state } = useSubmit({
    mutationFn: (body: Record<string, unknown>): Promise<unknown> => {
      switch (kind) {
        case "collection":
          return createCollection(body as never, key);
        case "payment_out":
          return createPaymentOut(body as never, key);
        case "manual":
          return createManualEntry(body as never, key);
        case "opening":
          return createOpeningBalance(body as never, key);
        default:
          return createTransfer(body as never, key);
      }
    },
    invalidate: [ledgerKeys.all, invoiceKeys.all, ["customers"]],
    onSuccess: () => {
      toast.success(t(`ledger.dialog.${kind}.done`));
      onClose();
    },
  });

  const activeCash = (cashAccounts.data?.results ?? []).filter(
    (one) => one.is_active && one.currency === currency && one.id !== cash?.id,
  );
  const targets = (counterparties.data?.results ?? []).filter(
    (one) => one.currency === currency && one.id !== account?.id,
  );

  function send() {
    const parsed = parseMoneyInput(amount);
    if (parsed === null || Number(parsed) <= 0) {
      setAmountError(t("ledger.dialog.amountInvalid"));
      return;
    }
    setAmountError("");
    const base = { amount: parsed, date };
    switch (kind) {
      case "collection": {
        const applies = invoice
          ? [{ invoice: invoice.id, amount: (Math.min(Number(parsed), Number(invoice.remaining))).toFixed(2) }]
          : applyToInvoices
            ? allocate(Number(parsed), openInvoices.data ?? [])
            : [];
        submit({ ...base, account: account?.id, cash_account: cashAccount, method, note, applies });
        return;
      }
      case "payment_out":
        submit({ ...base, account: account?.id, cash_account: cashAccount, method, note });
        return;
      case "manual":
        submit({ ...base, account: account?.id, direction, reason: note });
        return;
      case "opening":
        submit(account ? { ...base, account: account.id, direction } : { ...base, cash_account: cash?.id, direction });
        return;
      case "transfer_account":
        submit({ ...base, kind: "account", from_account: account?.id, to_account: target, note });
        return;
      case "transfer_cash":
        submit({ ...base, kind: "cash", from_cash: cash?.id, to_cash: target, note });
        return;
    }
  }

  const title = t(`ledger.dialog.${kind}.title`, { name: account?.name ?? cash?.name ?? "" });
  const ready =
    Boolean(amount.trim()) &&
    (!needsCash || kind === "transfer_cash" || Boolean(cashAccount)) &&
    (kind !== "transfer_account" && kind !== "transfer_cash" ? true : Boolean(target)) &&
    (kind !== "manual" || Boolean(note.trim()));

  const open = openInvoices.data ?? [];
  const preview = kind === "collection" && !invoice && applyToInvoices ? allocate(Number(parseMoneyInput(amount) ?? 0), open) : [];

  return (
    <Modal open onClose={onClose} label={title} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <h2 className="text-cardtitle">{title}</h2>
        <p className="text-help text-muted-foreground">{t(`ledger.dialog.${kind}.intro`)}</p>
        {amountError && <Alert tone="error" block title={amountError} />}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("ledger.fields.amount", { currency })} htmlFor="money-amount" required error={state.fields.amount}>
            <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
          </Field>
          <Field label={t("ledger.fields.date")} htmlFor="money-date" bindChild={false} error={state.fields.date}>
            <DatePicker id="money-date" value={date} onChange={setDate} max={todayIso()} />
          </Field>
        </div>

        {(kind === "collection" || kind === "payment_out") && (
          <>
            <Field label={t("ledger.fields.cashAccount")} htmlFor="money-cash" required bindChild={false} error={state.fields.cash_account}>
              <SearchableSelect
                id="money-cash"
                value={cashAccount}
                onChange={setCashAccount}
                required
                placeholder={t("ledger.fields.pickCash")}
                options={activeCash.map((one) => ({ value: one.id, label: one.name, hint: enumLabel("ledger.cashKind", one.kind) }))}
              />
            </Field>
            <Segmented
              name="method"
              label={t("ledger.fields.method")}
              options={METHODS.map((value) => ({ value, label: enumLabel("ledger.method", value) }))}
              value={method}
              onChange={setMethod}
            />
          </>
        )}

        {(kind === "manual" || kind === "opening") && (
          <Segmented
            name="direction"
            label={t("ledger.fields.direction")}
            options={DIRECTIONS.map((value) => ({
              value,
              label: t(`ledger.direction.${cash && kind === "opening" ? `cash_${value}` : value}`),
            }))}
            value={direction}
            onChange={setDirection}
          />
        )}

        {kind === "transfer_account" && (
          <Field label={t("ledger.fields.toAccount")} htmlFor="money-target" required bindChild={false} error={state.fields.to_account}>
            <SearchableSelect
              id="money-target"
              value={target}
              onChange={setTarget}
              required
              placeholder={t("ledger.fields.pickAccount")}
              options={targets.map((one) => ({ value: one.id, label: one.name, hint: enumLabel("ledger.kind", one.kind) }))}
            />
          </Field>
        )}
        {kind === "transfer_cash" && (
          <Field label={t("ledger.fields.toCash")} htmlFor="money-target" required bindChild={false} error={state.fields.to_cash}>
            <SearchableSelect
              id="money-target"
              value={target}
              onChange={setTarget}
              required
              placeholder={t("ledger.fields.pickCash")}
              options={activeCash.map((one) => ({ value: one.id, label: one.name, hint: enumLabel("ledger.cashKind", one.kind) }))}
            />
          </Field>
        )}

        {kind === "collection" && !invoice && open.length > 0 && (
          <div className="flex flex-col gap-2 rounded-md border border-border-subtle p-3">
            <label className="flex items-center gap-2 text-body">
              <input type="checkbox" checked={applyToInvoices} onChange={(event) => setApplyToInvoices(event.target.checked)} />
              {t("ledger.dialog.collection.applyOldest")}
            </label>
            {applyToInvoices && (
              <ul className="flex flex-col gap-1 text-help text-muted-foreground">
                {open.map((one) => {
                  const applied = preview.find((entry) => entry.invoice === one.id);
                  return (
                    <li key={one.id} className="flex justify-between gap-2 tnum">
                      <span>
                        {one.invoice_number || "—"} · {one.invoice_date ? toDisplay(one.invoice_date) : ""}
                      </span>
                      <span>
                        {applied ? formatMoney(applied.amount, currency) : "—"} / {formatMoney(one.remaining, currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {kind !== "opening" && (
          <Field
            label={kind === "manual" ? t("ledger.fields.reason") : t("ledger.fields.note")}
            htmlFor="money-note"
            required={kind === "manual"}
            error={state.fields.reason ?? state.fields.note}
          >
            <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} />
          </Field>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={state.pending || !ready} className="min-w-32">
            {state.pending ? t("common.saving") : t(`ledger.dialog.${kind}.submit`)}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
