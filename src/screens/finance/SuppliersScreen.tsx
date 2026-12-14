import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { createSupplier, ledgerKeys, suppliersQuery, updateSupplier, type Supplier } from "@/api/ledger-queries";
import { errorMessage, supportReference } from "@/api/errors";
import { useSubmit } from "@/lib/form";
import { canReadLedger, canRecordMoney } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";

/**
 * The firm's suppliers: who it buys parts and services from. Each has an
 * account (cari) where what the firm owes them and what it paid them meet;
 * the name opens it.
 */
export function SuppliersScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canReadLedger(role);
  const suppliers = useQuery({ ...suppliersQuery(), enabled: allowed });
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);

  if (!allowed) return <PlanRestricted titleKey="ledger.restricted" />;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title">{t("ledger.suppliers.title")}</h1>
          <p className="text-help text-muted-foreground">{t("ledger.suppliers.intro")}</p>
        </div>
        {canRecordMoney(role) && (
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            {t("ledger.suppliers.add")}
          </Button>
        )}
      </div>

      {suppliers.isPending ? (
        <TableSkeleton columns={3} rows={3} />
      ) : suppliers.isError ? (
        <ListError
          message={errorMessage(suppliers.error, t)}
          reference={supportReference(suppliers.error)}
          onRetry={() => void suppliers.refetch()}
        />
      ) : suppliers.data.results.length === 0 ? (
        <p className="text-help text-subtle">{t("ledger.suppliers.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {suppliers.data.results.map((one) => (
            <li
              key={one.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-card p-3"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                {one.account ? (
                  <Link to="/finance/accounts/$id" params={{ id: one.account }} className="text-cell font-medium hover:underline">
                    {one.name}
                  </Link>
                ) : (
                  <span className="text-cell font-medium">{one.name}</span>
                )}
                <span className="text-help text-muted-foreground">
                  {[one.tax_office, one.tax_number, one.phone, one.email].filter(Boolean).join(" · ") || "—"}
                </span>
              </span>
              {canRecordMoney(role) && (
                <Button size="xs" variant="ghost" onClick={() => setEditing(one)}>
                  {t("common.edit")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing && <SupplierForm record={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SupplierForm({ record, onClose }: { record?: Supplier; onClose: () => void }) {
  const { t } = useTranslation();
  const { submit, state } = useSubmit({
    mutationFn: (body: Record<string, unknown>) =>
      record ? updateSupplier(record.id, body) : createSupplier(body as never),
    invalidate: [ledgerKeys.all],
    onSuccess: onClose,
  });
  const title = record ? record.name : t("ledger.suppliers.add");
  const value = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
  return (
    <Modal open onClose={onClose} label={title} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          submit({
            name: value(form, "name"),
            tax_office: value(form, "tax_office"),
            tax_number: value(form, "tax_number"),
            phone: value(form, "phone"),
            email: value(form, "email"),
            address_note: value(form, "address_note"),
            notes: value(form, "notes"),
          });
        }}
      >
        <h2 className="text-cardtitle">{title}</h2>
        <Field label={t("ledger.fields.name")} htmlFor="supplier-name" required error={state.fields.name}>
          <Input name="name" required maxLength={200} defaultValue={record?.name ?? ""} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("ledger.suppliers.taxOffice")} htmlFor="supplier-tax-office" error={state.fields.tax_office}>
            <Input name="tax_office" maxLength={100} defaultValue={record?.tax_office ?? ""} />
          </Field>
          <Field label={t("ledger.suppliers.taxNumber")} htmlFor="supplier-tax-number" error={state.fields.tax_number}>
            <Input name="tax_number" inputMode="numeric" maxLength={11} defaultValue={record?.tax_number ?? ""} />
          </Field>
          <Field label={t("ledger.suppliers.phone")} htmlFor="supplier-phone" error={state.fields.phone}>
            <Input name="phone" type="tel" maxLength={30} defaultValue={record?.phone ?? ""} />
          </Field>
          <Field label={t("ledger.suppliers.email")} htmlFor="supplier-email" error={state.fields.email}>
            <Input name="email" type="email" maxLength={200} defaultValue={record?.email ?? ""} />
          </Field>
        </div>
        <Field label={t("ledger.suppliers.address")} htmlFor="supplier-address" error={state.fields.address_note}>
          <Input name="address_note" maxLength={300} defaultValue={record?.address_note ?? ""} />
        </Field>
        <Field label={t("ledger.suppliers.notes")} htmlFor="supplier-notes" error={state.fields.notes}>
          <Textarea name="notes" rows={2} defaultValue={record?.notes ?? ""} />
        </Field>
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
