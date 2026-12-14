import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Link,
  useNavigate,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Layers } from "lucide-react";
import {
  buildingKeys,
  buildingQuery,
  complexListQuery,
  createBuilding,
  customerListQuery,
  customerQuery,
  updateBuilding,
  type Building,
  type BuildingWrite,
} from "@/api/queries";
import { allOf, type BuildingType } from "@/api/enums";
import { formValues, useIdempotencyKey, useSubmit } from "@/lib/form";
import { enumLabel } from "@/lib/i18n";
import {
  addressBlockDefaults,
  currentAddressInput,
  editWriteBody,
  pickOptions,
  pickWrote,
  resolvePick,
  type FilledAddress,
  type PickWrote,
} from "@/lib/address-book";
import { AddressSelect } from "@/components/forms/AddressSelect";
import { BulkElevatorsDialog } from "@/components/onboarding/BulkElevatorsDialog";
import { SavedAddressPicker } from "@/components/forms/SavedAddressPicker";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { DetailSkeleton, DetailError } from "@/components/list/ListStates";

const TYPES = allOf<BuildingType>()([
  "residential",
  "commercial",
  "mixed_use",
  "public",
  "hospital",
  "mall",
  "hotel",
  "school",
  "industrial",
]);

export function BuildingFormScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams({ strict: false }) as { id?: string };
  const search = useSearch({ strict: false }) as { customer?: string };
  const editing = Boolean(id);
  const [bulk, setBulk] = useState(false);

  const existing = useQuery({ ...buildingQuery(id ?? ""), enabled: editing });
  const idempotencyKey = useIdempotencyKey();

  // Every customer, because this is a picker rather than a list: a firm with
  // sixty customers should see all of them without paging inside a form.
  const customers = useQuery(customerListQuery({ page_size: 100 }));
  const [customerId, setCustomerId] = useState(search.customer ?? "");

  // What the picker is currently set to: the local choice wins, so changing the
  // customer on an edit re-reads the complexes rather than going on offering
  // the previous customer's.
  const selectedCustomer = customerId || existing.data?.customer_id || "";

  // The complex is tracked for one reason: its address is offered as "Site
  // adresi". null means "still the record's own"; "" means none.
  const [complexId, setComplexId] = useState<string | null>(null);
  const selectedComplex = complexId ?? existing.data?.complex_id ?? "";

  // The last pick, and a counter that remounts the address block so its
  // uncontrolled fields take the picked values. It is never cleared: changing
  // the customer resets the picker, not what was already filled in.
  const [picked, setPicked] = useState<{
    fill: FilledAddress;
    wrote: PickWrote;
    n: number;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // A building's customer must match its complex's customer — the server checks
  // it (spec 5.9), so the list is narrowed to the one already chosen rather
  // than offering every complex and letting the save fail.
  const complexes = useQuery({
    ...complexListQuery({ customer: selectedCustomer, page_size: 100 }),
    enabled: Boolean(selectedCustomer),
  });

  // The addresses come from the selected customer's own record, not from the
  // list above: that list is one page of at most 100, and a firm with more
  // customers than that never saw the addresses of the ones past it.
  const customerDetail = useQuery({
    ...customerQuery(selectedCustomer),
    enabled: Boolean(selectedCustomer),
  });
  const complexRecord = selectedComplex
    ? complexes.data?.results.find((c) => c.id === selectedComplex)
    : undefined;
  const addressOptions = pickOptions(
    customerDetail.data?.addresses ?? [],
    complexRecord ?? null,
  );

  const { submit, state } = useSubmit<BuildingWrite, Building>({
    mutationFn: (body) =>
      editing
        ? updateBuilding(id as string, body)
        : createBuilding(body, idempotencyKey),
    invalidate: [buildingKeys.all],
    onSuccess: () => void navigate({ to: "/buildings" }),
  });

  if (editing && existing.isPending) return <DetailSkeleton />;
  if (editing && (existing.isError || !existing.data)) {
    return (
      <DetailError
        error={existing.error}
        onRetry={() => void existing.refetch()}
        back={{ to: "/buildings", labelKey: "building.title" }}
      />
    );
  }

  const record = existing.data;
  const address = addressBlockDefaults(record, picked?.fill ?? null);

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1.5">
        <nav className="flex items-center gap-1.5 text-help text-muted-foreground">
          <Link to="/buildings" className="hover:underline">
            {t("building.title")}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <span className="text-foreground">
            {editing ? t("common.edit") : t("building.add")}
          </span>
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-title">
            {editing ? record?.name : t("building.add")}
          </h1>
          {editing && id && (
            <Button variant="secondary" onClick={() => setBulk(true)}>
              <Layers aria-hidden="true" />
              {t("bulkElevators.title")}
            </Button>
          )}
        </div>
        {bulk && id && (
          <BulkElevatorsDialog building={id} onClose={() => setBulk(false)} />
        )}
      </div>

      <form
        ref={formRef}
        className="flex max-w-2xl flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const values: Record<string, unknown> = formValues(
            event.currentTarget,
          );
          if (editing && record) {
            // formValues drops an empty string, which is right for a field left
            // blank and wrong for one deliberately cleared: a PATCH without the
            // key leaves the old value. The pin is the same case: the picker
            // renders its hidden inputs only while it holds one.
            const body = editWriteBody(values, record, [
              "street",
              "building_number",
              "address_note",
            ]);
            if (record.complex_id && body.complex === undefined)
              body.complex = null;
            submit(body as unknown as BuildingWrite);
            return;
          }
          submit(values as unknown as BuildingWrite);
        }}
      >
        <Field
          label={t("customer.singular")}
          htmlFor="bf-customer"
          required
          error={state.fields.customer}
          bindChild={false}
        >
          <SearchableSelect
            id="bf-customer"
            name="customer"
            required
            defaultValue={String(selectedCustomer ?? "")}
            disabled={customers.isPending}
            invalid={Boolean(state.fields.customer)}
            placeholder={t("building.selectCustomer")}
            onChange={(value) => {
              setCustomerId(value);
              // The complex select remounts below and drops the old complex;
              // a site of the previous customer must not be offered either.
              setComplexId("");
            }}
            options={(customers.data?.results ?? []).map((customer) => ({
              value: String(customer.id),
              label: customer.legal_name,
            }))}
          />
        </Field>

        <Field
          label={t("building.fields.complex")}
          htmlFor="bf-complex"
          hint={t("complex.pickerHint")}
          error={state.fields.complex}
          bindChild={false}
        >
          <SearchableSelect
            id="bf-complex"
            name="complex"
            // Remounted when the customer changes, which clears a complex that
            // belonged to the previous one. Leaving it selected would send the
            // server a pair it is bound to reject.
            key={selectedCustomer}
            defaultValue={selectedComplex}
            onChange={setComplexId}
            disabled={!selectedCustomer || complexes.isPending}
            invalid={Boolean(state.fields.complex)}
            placeholder={t("complex.none")}
            // An explicit empty row, so a building can be taken back out of a
            // complex. Without one the field is a trap: choosable, never
            // unchoosable.
            options={[
              { value: "", label: t("complex.none") },
              ...(complexes.data?.results ?? []).map((complex) => ({
                value: complex.id,
                label: complex.name,
              })),
            ]}
          />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={t("building.fields.name")}
            htmlFor="bf-name"
            required
            error={state.fields.name}
          >
            <Input
              name="name"
              required
              maxLength={120}
              defaultValue={record?.name}
              invalid={Boolean(state.fields.name)}
            />
          </Field>

          <Field
            label={t("building.fields.type")}
            htmlFor="bf-type"
            required
            error={state.fields.type}
            bindChild={false}
          >
            <SearchableSelect
              id="bf-type"
              name="type"
              required
              defaultValue={record?.type ?? "residential"}
              invalid={Boolean(state.fields.type)}
              options={TYPES.map((value) => ({
                value,
                label: enumLabel("building.type", value),
              }))}
            />
          </Field>
        </div>

        <SavedAddressPicker
          // Reset when the customer changes, so it offers the new customer's
          // addresses with nothing chosen.
          // Also when the complex changes: "Site adresi" would otherwise go on
          // showing, now naming a different site than the one that was copied.
          key={`${selectedCustomer}:${selectedComplex}`}
          customerId={selectedCustomer}
          loading={customerDetail.isPending && Boolean(selectedCustomer)}
          options={addressOptions}
          onPick={(fill) => {
            // `wrote` is what this pick supplies of its own; the next pick
            // uses it to tell its pin and note from ones the user set.
            const resolved = resolvePick(
              fill,
              currentAddressInput(formRef.current),
              picked?.wrote ?? null,
            );
            setPicked({
              fill: resolved,
              wrote: pickWrote(fill),
              n: (picked?.n ?? 0) + 1,
            });
          }}
        />

        {/* Remounted on a pick: these fields are uncontrolled and read their
            defaults once. Only the address controls live inside. */}
        <div key={picked?.n ?? 0} className="flex flex-col gap-5">
          <AddressSelect
            name="neighborhood"
            error={state.fields.neighborhood}
            initial={address.initial}
            // `BuildingWriteRequest` carries latitude and longitude, so a pin
            // dropped here is a pin that gets saved. That is the whole test for
            // whether a screen may show a map.
            location={{ initial: address.pin }}
          />

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={t("building.fields.street")}
              htmlFor="bf-street"
              error={state.fields.street}
            >
              <Input
                name="street"
                maxLength={150}
                defaultValue={address.street}
              />
            </Field>
            <Field
              label={t("building.fields.buildingNumber")}
              htmlFor="bf-number"
              error={state.fields.building_number}
            >
              <Input
                name="building_number"
                maxLength={20}
                defaultValue={address.buildingNumber}
              />
            </Field>
          </div>

          <Field
            label={t("building.fields.addressNote")}
            htmlFor="bf-note"
            // Optional, but often the only thing that gets a lift engineer to the
            // right entrance in a district they do not know.
            hint={t("building.addressNoteHint")}
            error={state.fields.address_note}
          >
            <Textarea
              name="address_note"
              rows={2}
              defaultValue={address.addressNote}
            />
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={t("building.fields.floorCount")}
            htmlFor="bf-floors"
            error={state.fields.floor_count}
          >
            <Input
              name="floor_count"
              type="number"
              min={1}
              defaultValue={record?.floor_count ?? ""}
            />
          </Field>
          <Field
            label={t("building.fields.unitCount")}
            htmlFor="bf-units"
            error={state.fields.unit_count}
          >
            <Input
              name="unit_count"
              type="number"
              min={1}
              defaultValue={record?.unit_count ?? ""}
            />
          </Field>
        </div>

        <div className="flex items-center gap-2">
          <Button type="submit" disabled={state.pending}>
            {state.pending ? t("common.saving") : t("common.save")}
          </Button>
          <Link
            to="/buildings"
            className="text-body text-muted-foreground hover:underline"
          >
            {t("common.cancel")}
          </Link>
        </div>
      </form>
    </div>
  );
}
