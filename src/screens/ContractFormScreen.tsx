import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import {
  contractKeys,
  contractQuery,
  createContract,
  customerListQuery,
  updateContract,
  type Contract,
  type ContractWrite,
} from "@/api/queries";
import {
  allOf,
  type BillingPeriod,
  type ContractScope,
  type PricingType,
} from "@/api/enums";
import { formValues, useIdempotencyKey, useSubmit } from "@/lib/form";
import { enumLabel } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { DetailSkeleton, DetailError } from "@/components/list/ListStates";

const SCOPES = allOf<ContractScope>()([
  "maintenance_only",
  "maintenance_and_repair",
  "full_coverage",
]);
const PRICING = allOf<PricingType>()(["per_elevator", "flat"]);
const BILLING = allOf<BillingPeriod>()(["monthly", "quarterly", "semiannual", "annual"]);

export function ContractFormScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams({ strict: false }) as { id?: string };
  const search = useSearch({ strict: false }) as { customer?: string };
  const editing = Boolean(id);

  const existing = useQuery({ ...contractQuery(id ?? ""), enabled: editing });
  const customers = useQuery(customerListQuery({ page_size: 100 }));
  const idempotencyKey = useIdempotencyKey();

  /**
   * Tracked only so the end-date calendar can grey out the days before it.
   * Null until the user touches the field, so the record's own start date is
   * still what the calendar reads on an edit form that has not been changed.
   */
  const [startDate, setStartDate] = useState<string | null>(null);

  const { submit, state } = useSubmit<ContractWrite, Contract>({
    mutationFn: (body) =>
      editing ? updateContract(id as string, body) : createContract(body, idempotencyKey),
    invalidate: [contractKeys.all],
    onSuccess: (contract) =>
      void navigate({ to: "/contracts/$id", params: { id: contract.id } }),
  });

  if (editing && existing.isPending) return <DetailSkeleton />;
  if (editing && (existing.isError || !existing.data)) {
    return (
      <DetailError error={existing.error} onRetry={() => void existing.refetch()} back={{ to: "/contracts", labelKey: "contract.title" }} />
    );
  }

  const record = existing.data;
  // The server omits these entirely for roles that may not see money, so their
  // absence is the answer. A role check here would be a second rule.
  const showsMoney = !record || "monthly_fee" in record;

  /**
   * The sentence under the VAT rate box.
   *
   * It used to be one permanent warning — leave it blank and no VAT is
   * calculated — which was a guess wearing the clothes of a fact: the client
   * had no way to know whether a rate had been stated on the record in front of
   * it. `vat_status` is the answer that was missing, so the hint now describes
   * this contract rather than every contract at once.
   *
   * A new contract has no state to describe and cannot be saved without a rate,
   * so it is told that instead.
   */
  function vatRateHint(): string {
    if (!editing) return t("contract.vatHint.new");
    switch (record?.vat_status) {
      case "applied":
        return t("contract.vatHint.applied");
      case "zero_rated":
        return t("contract.vatHint.zeroRated");
      default:
        // `unset`, and the contracts written before a rate was required. The
        // same fact either way: nobody has stated one, and until somebody does
        // this contract has no total.
        return t("contract.vatHint.unset");
    }
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1.5">
        <nav className="flex items-center gap-1.5 text-help text-muted-foreground">
          <Link to="/contracts" className="hover:underline">
            {t("contract.title")}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <span className="text-foreground">{editing ? t("common.edit") : t("contract.add")}</span>
        </nav>
        <h1 className="text-title">
          {editing ? record?.contract_number : t("contract.add")}
        </h1>
      </div>

      <form
        className="flex max-w-2xl flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const values = formValues(event.currentTarget) as Record<string, unknown>;
          values.auto_renew = Boolean(
            (event.currentTarget.elements.namedItem("auto_renew") as HTMLInputElement)?.checked,
          );
          // Sent even when empty: clearing it is how an edit stops the rise.
          values.renewal_increase_percent = values.renewal_increase_percent ?? null;
          submit(values as unknown as ContractWrite);
        }}
      >

        <Field
          label={t("customer.singular")}
          htmlFor="kf-customer"
          required
          error={state.fields.customer}
          bindChild={false}
        >
          <SearchableSelect
            id="kf-customer"
            name="customer"
            required
            defaultValue={String(record?.customer_id ?? search.customer ?? "")}
            disabled={customers.isPending}
            invalid={Boolean(state.fields.customer)}
            placeholder={t("building.selectCustomer")}
            options={(customers.data?.results ?? []).map((customer) => ({
              value: String(customer.id),
              label: customer.legal_name,
            }))}
          />
        </Field>

        <Field
          label={t("contract.fields.scope")}
          htmlFor="kf-scope"
          required
          error={state.fields.scope}
          bindChild={false}
        >
          <SearchableSelect
            id="kf-scope"
            name="scope"
            required
            defaultValue={record?.scope ?? "maintenance_only"}
            invalid={Boolean(state.fields.scope)}
            options={SCOPES.map((value) => ({
              value,
              label: enumLabel("contract.scope", value),
            }))}
          />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={t("contract.fields.startDate")}
            htmlFor="kf-start"
            required
            error={state.fields.start_date}
          >
            <DatePicker
              name="start_date"
              required
              defaultValue={record?.start_date}
              onChange={setStartDate}
              invalid={Boolean(state.fields.start_date)}
            />
          </Field>
          <Field
            label={t("contract.fields.endDate")}
            htmlFor="kf-end"
            required
            // The server refuses an end date before the start; there is no
            // useful version of that rule to duplicate here. `min` only greys
            // the days out — a date typed into the box is still submitted, and
            // the refusal that comes back is the one that counts.
            error={state.fields.end_date}
          >
            <DatePicker
              name="end_date"
              required
              defaultValue={record?.end_date}
              min={startDate ?? record?.start_date}
              invalid={Boolean(state.fields.end_date)}
            />
          </Field>
        </div>

        {showsMoney && (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label={t("contract.fields.pricingType")}
                htmlFor="kf-pricing"
                required
                error={state.fields.pricing_type}
                bindChild={false}
              >
                <SearchableSelect
                  id="kf-pricing"
                  name="pricing_type"
                  required
                  defaultValue={record?.pricing_type ?? "per_elevator"}
                  invalid={Boolean(state.fields.pricing_type)}
                  options={PRICING.map((value) => ({
                    value,
                    label: enumLabel("contract.pricingType", value),
                  }))}
                />
              </Field>

              <Field
                label={t("contract.fields.monthlyFee")}
                htmlFor="kf-fee"
                hint={t("contract.monthlyFeeHint")}
                error={state.fields.monthly_fee}
              >
                <Input
                  name="monthly_fee"
                  inputMode="decimal"
                  defaultValue={record?.monthly_fee ?? ""}
                />
              </Field>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label={t("contract.fields.vatRate")}
                htmlFor="kf-vat"
                // Required on create and only on create, which is exactly the
                // server's rule: PATCH stays partial, so a contract written
                // before the rate was required can still have its notes edited
                // without one being invented for it. Marking it required here
                // as well would be the browser holding a rule the server does
                // not hold.
                required={!editing}
                hint={vatRateHint()}
                error={state.fields.vat_rate}
              >
                <Input
                  name="vat_rate"
                  inputMode="decimal"
                  required={!editing}
                  invalid={Boolean(state.fields.vat_rate)}
                  defaultValue={record?.vat_rate ?? ""}
                />
              </Field>

              <Field
                label={t("contract.fields.billingPeriod")}
                htmlFor="kf-billing"
                error={state.fields.billing_period}
                bindChild={false}
              >
                <SearchableSelect
                  id="kf-billing"
                  name="billing_period"
                  defaultValue={record?.billing_period ?? "monthly"}
                  invalid={Boolean(state.fields.billing_period)}
                  options={BILLING.map((value) => ({
                    value,
                    label: enumLabel("contract.billingPeriod", value),
                  }))}
                />
              </Field>
            </div>
          </>
        )}

        <label className="flex items-start gap-2.5" htmlFor="kf-auto-renew">
          <input
            id="kf-auto-renew"
            name="auto_renew"
            type="checkbox"
            defaultChecked={record?.auto_renew ?? false}
            className="checkbox mt-0.5"
          />
          <span className="flex flex-col leading-tight">
            <span className="text-body">{t("contract.fields.autoRenew")}</span>
            <span className="text-help text-muted-foreground">{t("contract.autoRenewHint")}</span>
          </span>
        </label>

        <Field
          label={t("contract.fields.renewalIncrease")}
          htmlFor="kf-renewal-increase"
          hint={t("contract.renewalIncreaseHint")}
          error={state.fields.renewal_increase_percent}
        >
          <Input
            name="renewal_increase_percent"
            inputMode="decimal"
            className="max-w-32"
            invalid={Boolean(state.fields.renewal_increase_percent)}
            defaultValue={record?.renewal_increase_percent ?? ""}
          />
        </Field>

        <Field label={t("customer.fields.notes")} htmlFor="kf-notes" error={state.fields.notes}>
          <Textarea name="notes" rows={3} defaultValue={record?.notes} />
        </Field>

        <div className="flex items-center gap-2">
          <Button type="submit" disabled={state.pending}>
            {state.pending ? t("common.saving") : t("common.save")}
          </Button>
          <Link
            to={editing ? "/contracts/$id" : "/contracts"}
            params={editing ? { id: id as string } : undefined}
            className="text-body text-muted-foreground hover:underline"
          >
            {t("common.cancel")}
          </Link>
        </div>
      </form>
    </div>
  );
}
