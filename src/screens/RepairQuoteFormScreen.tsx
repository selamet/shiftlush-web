import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { createQuote, quoteKeys, quoteQuery, updateQuote, type RepairQuote } from "@/api/queries";
import { useSubmit } from "@/lib/form";
import { parseMoneyInput } from "@/lib/money";
import { useSession } from "@/lib/session";
import { canWriteQuotes } from "@/lib/quotes";
import { DetailSkeleton, DetailError } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Input, Textarea } from "@/components/ui/field";

/**
 * A quote's terms: what will be done, labour and parts (net of VAT), the VAT
 * rate and how long the offer holds.
 *
 * New quotes arrive here from the defect they fix (`?nonconformity=`), whose
 * description the server copies when this one is left empty, or from a lift
 * (`?elevator=`). Editing is for drafts only; once sent, the customer holds
 * the terms.
 */
export function RepairQuoteFormScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const { id } = useParams({ strict: false }) as { id?: string };
  const search = useSearch({ strict: false }) as { nonconformity?: string; elevator?: string };
  const editing = Boolean(id);
  const existing = useQuery({ ...quoteQuery(id ?? ""), enabled: editing });

  if (!canWriteQuotes(role)) return <PlanRestricted titleKey="quote.restricted" />;
  if (editing && existing.isPending) return <DetailSkeleton />;
  if (editing && existing.isError) {
    return (
      <DetailError
        error={existing.error}
        onRetry={() => void existing.refetch()}
        back={{ to: "/repair-quotes", labelKey: "quote.title" }}
      />
    );
  }
  if (!editing && !search.nonconformity && !search.elevator) {
    return (
      <div className="flex flex-col gap-3 p-6">
        <Alert tone="info" title={t("quote.startFromDefect")} />
        <Link to="/repair-quotes" className="text-primary hover:underline">
          {t("quote.title")}
        </Link>
      </div>
    );
  }
  return (
    <QuoteForm
      record={existing.data}
      nonconformity={search.nonconformity}
      elevator={search.elevator}
    />
  );
}

function QuoteForm({
  record,
  nonconformity,
  elevator,
}: {
  record?: RepairQuote;
  nonconformity?: string;
  elevator?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [validUntil, setValidUntil] = useState(record?.valid_until ?? "");
  const [moneyError, setMoneyError] = useState("");

  const { submit, state } = useSubmit({
    mutationFn: (body: Record<string, unknown>) =>
      record ? updateQuote(record.id, body) : createQuote(body as Parameters<typeof createQuote>[0]),
    invalidate: [quoteKeys.all],
    onSuccess: (saved: RepairQuote) => void navigate({ to: "/repair-quotes/$id", params: { id: saved.id } }),
  });
  const fields = state.fields;

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1.5">
        <nav className="flex items-center gap-1.5 text-help text-muted-foreground">
          <Link to="/repair-quotes" className="hover:underline">
            {t("quote.title")}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <span className="text-foreground">{record ? record.number : t("quote.add")}</span>
        </nav>
        <h1 className="text-title">{record ? t("quote.singularNumber", { number: record.number }) : t("quote.add")}</h1>
        {record && (
          <p className="text-help text-muted-foreground">
            {record.customer_name} · {record.building_name} · {record.elevator_name}
          </p>
        )}
      </div>

      <form
        className="flex max-w-2xl flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const labour = String(form.get("labour_amount") ?? "").trim();
          const parts = String(form.get("parts_amount") ?? "").trim();
          const vat = String(form.get("vat_rate") ?? "").trim();
          const labourValue = labour ? parseMoneyInput(labour) : "0";
          const partsValue = parts ? parseMoneyInput(parts) : "0";
          const vatValue = vat ? parseMoneyInput(vat) : null;
          if (labourValue === null || partsValue === null || (vat && vatValue === null)) {
            setMoneyError(t("quote.amountInvalid"));
            return;
          }
          setMoneyError("");
          const body: Record<string, unknown> = {
            description: String(form.get("description") ?? "").trim(),
            labour_amount: labourValue,
            parts_amount: partsValue,
            valid_until: validUntil || null,
            notes: String(form.get("notes") ?? "").trim(),
          };
          if (vatValue !== null) body.vat_rate = vatValue;
          if (!record) {
            if (nonconformity) body.nonconformity = nonconformity;
            else if (elevator) body.elevator = elevator;
          }
          submit(body);
        }}
      >
        {moneyError && <Alert tone="error" block title={moneyError} />}

        <Field
          label={t("quote.fields.description")}
          htmlFor="quote-description"
          required={!nonconformity && !record}
          hint={nonconformity && !record ? t("quote.descriptionFromDefect") : undefined}
          error={fields.description}
        >
          <Textarea name="description" rows={4} maxLength={4000} defaultValue={record?.description ?? ""} />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={t("quote.fields.labour")} htmlFor="quote-labour" error={fields.labour_amount}>
            <Input name="labour_amount" inputMode="decimal" defaultValue={record?.labour_amount ?? ""} />
          </Field>
          <Field label={t("quote.fields.parts")} htmlFor="quote-parts" error={fields.parts_amount}>
            <Input name="parts_amount" inputMode="decimal" defaultValue={record?.parts_amount ?? ""} />
          </Field>
          <Field label={t("quote.fields.vatRate")} htmlFor="quote-vat" error={fields.vat_rate}>
            <Input name="vat_rate" inputMode="decimal" defaultValue={record?.vat_rate ?? "20"} />
          </Field>
        </div>
        <p className="-mt-3 text-help text-muted-foreground">{t("quote.amountsHint")}</p>

        <Field label={t("quote.fields.validUntil")} htmlFor="quote-valid-until" bindChild={false} error={fields.valid_until}>
          <DatePicker id="quote-valid-until" value={validUntil} onChange={setValidUntil} className="w-48" />
        </Field>

        <Field label={t("quote.fields.notes")} htmlFor="quote-notes" hint={t("quote.notesHint")} error={fields.notes}>
          <Textarea name="notes" rows={3} defaultValue={record?.notes ?? ""} />
        </Field>

        <div className="flex items-center gap-2">
          <Button type="submit" disabled={state.pending}>
            {state.pending ? t("common.saving") : t("common.save")}
          </Button>
          <Link
            to={record ? "/repair-quotes/$id" : "/repair-quotes"}
            params={record ? { id: record.id } : undefined}
            className="text-body text-muted-foreground hover:underline"
          >
            {t("common.cancel")}
          </Link>
        </div>
      </form>
    </div>
  );
}
