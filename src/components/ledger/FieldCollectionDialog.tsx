import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { customerQuery } from "@/api/queries";
import { createFieldCollection, ledgerKeys, type FieldCollectionCreate } from "@/api/ledger-queries";
import { useIdempotencyKey, useSubmit } from "@/lib/form";
import { enumLabel } from "@/lib/i18n";
import { parseMoneyInput } from "@/lib/money";
import { addEntry, attemptEntry, discardEntry, type OutboxEntry } from "@/lib/outbox";
import { sendFieldCollection } from "@/lib/field-collection-outbox";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { BalanceText } from "@/components/ledger/BalanceText";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";

const METHODS = ["cash", "transfer", "card"] as const;

type Delivery = "sent" | "queued";

/**
 * "Tahsilat al" at the door (F1): the customer's balance, an amount, how it
 * was paid, a note. Written to the outbox first and sent second, under one
 * key, so money taken where there is no signal is recorded once, later.
 * Cash goes to the collector's pocket; the server decides that, not this form.
 */
export function FieldCollectionDialog({
  customer,
  visit,
  fault,
  label,
  onClose,
}: {
  customer: { id: string; name: string };
  visit?: string;
  fault?: string;
  /** What the outbox lists it as while it waits, e.g. the lift's name. */
  label?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { userId } = useSession();
  const key = useIdempotencyKey();
  const details = useQuery(customerQuery(customer.id));
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<(typeof METHODS)[number]>("cash");
  const [note, setNote] = useState("");
  const [amountError, setAmountError] = useState("");
  const account = details.data?.accounts?.find((one) => one.currency === "TRY");

  async function deliver(body: FieldCollectionCreate): Promise<Delivery> {
    const draft = {
      id: key,
      userId: userId ?? "",
      kind: "field-collection" as const,
      label: `${customer.name}${label ? ` · ${label}` : ""}`,
      body,
      photos: [],
    };
    let entry: OutboxEntry | null = null;
    if (userId && typeof indexedDB !== "undefined") entry = await addEntry(draft).catch(() => null);
    if (!entry) {
      await createFieldCollection(body, key);
      return "sent";
    }
    const attempt = await attemptEntry(entry, sendFieldCollection);
    if (attempt.outcome === "sent") {
      await discardEntry(entry.id).catch(() => undefined);
      return "sent";
    }
    if (attempt.outcome === "queued") return "queued";
    await discardEntry(entry.id).catch(() => undefined);
    throw attempt.error;
  }

  const { submit, state } = useSubmit<FieldCollectionCreate, Delivery>({
    mutationFn: deliver,
    invalidate: [ledgerKeys.all, ["customers"]],
    onSuccess: (result) => {
      toast.success(t(result === "sent" ? "fieldCollection.done" : "fieldCollection.queued"));
      onClose();
    },
  });

  function send() {
    const parsed = parseMoneyInput(amount);
    if (!parsed || Number(parsed) <= 0) {
      setAmountError(t("ledger.dialog.amountInvalid"));
      return;
    }
    setAmountError("");
    submit({ customer: customer.id, amount: parsed, method, note, visit: visit ?? null, fault: fault ?? null });
  }

  const title = t("fieldCollection.title", { name: customer.name });
  return (
    <Modal open onClose={onClose} label={title} className="max-w-md">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <h2 className="text-cardtitle">{title}</h2>
        {account && (
          <div className="flex items-baseline justify-between gap-2 rounded-md bg-muted px-3 py-2">
            <span className="text-help text-muted-foreground">{t("ledger.fields.balance")}</span>
            <BalanceText balance={account.balance} currency={account.currency} />
          </div>
        )}
        {amountError && <Alert tone="error" block title={amountError} />}
        {state.message && <Alert tone="error" block title={state.message} />}
        <Field label={t("ledger.fields.amount", { currency: "TRY" })} htmlFor="field-amount" required error={state.fields.amount}>
          <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
        </Field>
        <Segmented
          name="field-method"
          label={t("ledger.fields.method")}
          options={METHODS.map((value) => ({ value, label: enumLabel("ledger.method", value) }))}
          value={method}
          onChange={setMethod}
        />
        <p className="text-help text-muted-foreground">
          {t(method === "cash" ? "fieldCollection.toPocket" : "fieldCollection.toOffice")}
        </p>
        <Field label={t("ledger.fields.note")} htmlFor="field-note" error={state.fields.note}>
          <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} />
        </Field>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={state.pending || !amount} className="min-w-32">
            {state.pending ? t("common.saving") : t("fieldCollection.submit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
