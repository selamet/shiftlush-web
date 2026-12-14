import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  ClipboardCheck,
  Plus,
  TriangleAlert,
  Truck,
} from "lucide-react";
import { errorMessage, supportReference } from "@/api/errors";
import { ledgerAccountsQuery } from "@/api/ledger-queries";
import { userListQuery } from "@/api/queries";
import {
  cancelPurchase,
  countStock,
  createPart,
  levelsQuery,
  openVan,
  partsQuery,
  purchasesQuery,
  recordPurchase,
  stockKeys,
  stockReportQuery,
  storesQuery,
  transferStock,
  updatePart,
  type Part,
  type PartUnit,
  type Store,
} from "@/api/stock-queries";
import { todayIso } from "@/lib/date";
import { formatDate, formatMoney } from "@/lib/format";
import { enumLabel } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { canWriteStock, formatQuantity, parseQuantity } from "@/lib/stock";
import { toast } from "@/lib/toast";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Segmented } from "@/components/ui/segmented";

type Tab = "parts" | "stores" | "purchases" | "report";
const TABS: readonly Tab[] = ["parts", "stores", "purchases", "report"];
const UNITS: readonly PartUnit[] = [
  "piece",
  "metre",
  "kilogram",
  "litre",
  "set",
];

/**
 * Stock (F4): the part catalogue, what the main store and each van hold,
 * purchases from suppliers, and the report valued at cost.
 */
export function StockScreen() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("parts");
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-title">{t("stock.title")}</h1>
        <p className="text-help text-muted-foreground">{t("stock.intro")}</p>
      </div>
      <Segmented
        name="stock-tab"
        label={t("stock.title")}
        labelHidden
        layout="inline"
        options={TABS.map((value) => ({
          value,
          label: t(`stock.tabs.${value}`),
        }))}
        value={tab}
        onChange={setTab}
      />
      {tab === "parts" && <PartsTab />}
      {tab === "stores" && <StoresTab />}
      {tab === "purchases" && <PurchasesTab />}
      {tab === "report" && <ReportTab />}
    </div>
  );
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: stockKeys.all });
}

// Parts ----------------------------------------------------------------------------

function PartsTab() {
  const { t } = useTranslation();
  const { role } = useSession();
  const [search, setSearch] = useState("");
  const parts = useQuery(partsQuery(search ? { q: search } : {}));
  const [editing, setEditing] = useState<Part | "new" | null>(null);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Input
          type="search"
          aria-label={t("stock.parts.search")}
          placeholder={t("stock.parts.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="max-w-xs"
        />
        {canWriteStock(role) && (
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            {t("stock.parts.add")}
          </Button>
        )}
      </div>
      {parts.isPending ? (
        <TableSkeleton columns={4} rows={4} />
      ) : parts.isError ? (
        <ListError
          message={errorMessage(parts.error, t)}
          reference={supportReference(parts.error)}
          onRetry={() => void parts.refetch()}
        />
      ) : parts.data.results.length === 0 ? (
        <p className="text-help text-subtle">{t("stock.parts.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {parts.data.results.map((part) => {
            const low =
              part.critical_level != null &&
              Number(part.on_hand) <= Number(part.critical_level);
            return (
              <li
                key={part.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-card p-3"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-cell font-medium">
                    {part.code} · {part.name}
                    {!part.is_active && (
                      <span className="ml-2 text-help text-muted-foreground">
                        {t("stock.parts.inactive")}
                      </span>
                    )}
                  </span>
                  <span className="text-help text-muted-foreground">
                    {[
                      part.sale_price
                        ? t("stock.parts.salePrice", {
                            price: formatMoney(part.sale_price),
                          })
                        : "",
                      part.cost_price
                        ? t("stock.parts.costPrice", {
                            price: formatMoney(part.cost_price),
                          })
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className={
                      low
                        ? "flex items-center gap-1 text-cell text-warning"
                        : "text-cell"
                    }
                  >
                    {low && (
                      <TriangleAlert
                        className="size-3.5"
                        aria-label={t("stock.critical")}
                      />
                    )}
                    {formatQuantity(part.on_hand ?? "0")}{" "}
                    {enumLabel("stock.unit", part.unit ?? "piece")}
                  </span>
                  {canWriteStock(role) && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setEditing(part)}
                    >
                      {t("common.edit")}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <PartForm
          record={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function PartForm({ record, onClose }: { record?: Part; onClose: () => void }) {
  const { t } = useTranslation();
  const refresh = useRefresh();
  const [unit, setUnit] = useState<string>(record?.unit ?? "piece");
  const [active, setActive] = useState(record?.is_active ?? true);
  const [fields, setFields] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      record ? updatePart(record.id, body) : createPart(body as never),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
    onError: (error) => {
      const details = (error as { fields?: Record<string, string> }).fields;
      if (details) setFields(details);
      toast.error(errorMessage(error, t));
    },
  });
  const title = record ? record.name : t("stock.parts.add");
  const money = (form: FormData, name: string) => {
    const value = parseQuantity(String(form.get(name) ?? ""));
    return value === "" ? null : value;
  };
  return (
    <Modal open onClose={onClose} label={title} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          save.mutate({
            code: String(form.get("code") ?? "").trim(),
            name: String(form.get("name") ?? "").trim(),
            unit,
            sale_price: money(form, "sale_price"),
            vat_rate: money(form, "vat_rate") ?? "20",
            critical_level: money(form, "critical_level"),
            notes: String(form.get("notes") ?? "").trim(),
            is_active: active,
          });
        }}
      >
        <h2 className="text-cardtitle">{title}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[10rem_1fr]">
          <Field
            label={t("stock.fields.code")}
            htmlFor="part-code"
            required
            error={fields.code}
          >
            <Input
              name="code"
              required
              maxLength={40}
              defaultValue={record?.code ?? ""}
            />
          </Field>
          <Field
            label={t("stock.fields.name")}
            htmlFor="part-name"
            required
            error={fields.name}
          >
            <Input
              name="name"
              required
              maxLength={200}
              defaultValue={record?.name ?? ""}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label={t("stock.fields.unit")} htmlFor="part-unit">
            <SearchableSelect
              id="part-unit"
              value={unit}
              onChange={setUnit}
              options={UNITS.map((value) => ({
                value,
                label: enumLabel("stock.unit", value),
              }))}
            />
          </Field>
          <Field
            label={t("stock.fields.salePrice")}
            htmlFor="part-sale-price"
            error={fields.sale_price}
          >
            <Input
              name="sale_price"
              inputMode="decimal"
              defaultValue={record?.sale_price ?? ""}
            />
          </Field>
          <Field
            label={t("stock.fields.vatRate")}
            htmlFor="part-vat-rate"
            error={fields.vat_rate}
          >
            <Input
              name="vat_rate"
              inputMode="decimal"
              defaultValue={record?.vat_rate ?? "20"}
            />
          </Field>
          <Field
            label={t("stock.fields.criticalLevel")}
            htmlFor="part-critical"
            error={fields.critical_level}
          >
            <Input
              name="critical_level"
              inputMode="decimal"
              defaultValue={record?.critical_level ?? ""}
            />
          </Field>
        </div>
        <Field label={t("stock.fields.notes")} htmlFor="part-notes">
          <Textarea name="notes" rows={2} defaultValue={record?.notes ?? ""} />
        </Field>
        {record && (
          <label className="flex items-center gap-2 text-body">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t("stock.parts.active")}
          </label>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={save.isPending} className="min-w-32">
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// Stores ---------------------------------------------------------------------------

function StoresTab() {
  const { t } = useTranslation();
  const { role } = useSession();
  const stores = useQuery(storesQuery());
  const [dialog, setDialog] = useState<"van" | "transfer" | "count" | null>(
    null,
  );
  const [chosen, setChosen] = useState<Store | null>(null);

  if (stores.isPending) return <TableSkeleton columns={3} rows={3} />;
  if (stores.isError) {
    return (
      <ListError
        message={errorMessage(stores.error, t)}
        reference={supportReference(stores.error)}
        onRetry={() => void stores.refetch()}
      />
    );
  }
  const all = stores.data.results;
  return (
    <section className="flex flex-col gap-3">
      {canWriteStock(role) && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setDialog("van")}>
            <Truck aria-hidden="true" />
            {t("stock.stores.openVan")}
          </Button>
          <Button variant="secondary" onClick={() => setDialog("transfer")}>
            <ArrowRightLeft aria-hidden="true" />
            {t("stock.stores.transfer")}
          </Button>
        </div>
      )}
      {all.map((store) => (
        <StoreCard
          key={store.id}
          store={store}
          onCount={
            canWriteStock(role)
              ? () => {
                  setChosen(store);
                  setDialog("count");
                }
              : undefined
          }
        />
      ))}
      {dialog === "van" && <VanDialog onClose={() => setDialog(null)} />}
      {dialog === "transfer" && (
        <TransferDialog stores={all} onClose={() => setDialog(null)} />
      )}
      {dialog === "count" && chosen && (
        <CountDialog store={chosen} onClose={() => setDialog(null)} />
      )}
    </section>
  );
}

function StoreCard({ store, onCount }: { store: Store; onCount?: () => void }) {
  const { t } = useTranslation();
  const levels = useQuery(levelsQuery({ store: store.id }));
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-cardtitle">
          {store.name}
          <span className="ml-2 text-help font-normal text-muted-foreground">
            {enumLabel("stock.storeKind", store.kind)}
          </span>
        </h2>
        {onCount && (
          <Button size="xs" variant="ghost" onClick={onCount}>
            <ClipboardCheck aria-hidden="true" />
            {t("stock.stores.count")}
          </Button>
        )}
      </div>
      {(levels.data?.results ?? []).length === 0 ? (
        <p className="text-help text-muted-foreground">
          {t("stock.stores.empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {(levels.data?.results ?? []).map((level) => (
            <li
              key={level.id}
              className="flex justify-between gap-2 py-1 text-cell"
            >
              <span>
                {level.part_code} · {level.part_name}
              </span>
              <span
                className={
                  Number(level.quantity) < 0 ? "text-destructive" : undefined
                }
              >
                {formatQuantity(level.quantity)}{" "}
                {enumLabel("stock.unit", level.unit)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DialogFrame({
  title,
  onClose,
  onSubmit,
  pending,
  children,
}: {
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  pending: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Modal open onClose={onClose} label={title} className="max-w-md">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <h2 className="text-cardtitle">{title}</h2>
        {children}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={pending}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function useStockWrite<T>(write: () => Promise<T>, onClose: () => void) {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: write,
    onSuccess: async () => {
      await refresh();
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
}

function VanDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const users = useQuery(
    userListQuery({ role: "technician", is_active: true, page_size: 100 }),
  );
  const [technician, setTechnician] = useState("");
  const save = useStockWrite(() => openVan(technician), onClose);
  return (
    <DialogFrame
      title={t("stock.stores.openVan")}
      onClose={onClose}
      onSubmit={() => technician && save.mutate()}
      pending={save.isPending}
    >
      <Field
        label={t("stock.fields.technician")}
        htmlFor="van-technician"
        required
      >
        <SearchableSelect
          id="van-technician"
          value={technician}
          onChange={setTechnician}
          required
          options={(users.data?.results ?? []).map((user) => ({
            value: user.id,
            label: user.full_name || user.email,
          }))}
        />
      </Field>
    </DialogFrame>
  );
}

function PartPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const parts = useQuery(partsQuery({ is_active: true }));
  return (
    <Field label={t("stock.fields.part")} htmlFor="stock-part" required>
      <SearchableSelect
        id="stock-part"
        value={value}
        onChange={onChange}
        required
        options={(parts.data?.results ?? []).map((part) => ({
          value: part.id,
          label: `${part.code} · ${part.name}`,
        }))}
      />
    </Field>
  );
}

function TransferDialog({
  stores,
  onClose,
}: {
  stores: Store[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [part, setPart] = useState("");
  const [source, setSource] = useState(
    stores.find((store) => store.kind === "main")?.id ?? "",
  );
  const [target, setTarget] = useState("");
  const [quantity, setQuantity] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const amount = parseQuantity(quantity);
  const save = useStockWrite(
    () =>
      transferStock(
        { part, store: source, target, quantity: amount, note: "" },
        key,
      ),
    onClose,
  );
  const options = stores.map((store) => ({
    value: store.id,
    label: store.name,
  }));
  return (
    <DialogFrame
      title={t("stock.stores.transfer")}
      onClose={onClose}
      onSubmit={() => part && source && target && amount && save.mutate()}
      pending={save.isPending}
    >
      <PartPicker value={part} onChange={setPart} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("stock.fields.from")} htmlFor="transfer-from" required>
          <SearchableSelect
            id="transfer-from"
            value={source}
            onChange={setSource}
            required
            options={options}
          />
        </Field>
        <Field label={t("stock.fields.to")} htmlFor="transfer-to" required>
          <SearchableSelect
            id="transfer-to"
            value={target}
            onChange={setTarget}
            required
            options={options.filter((option) => option.value !== source)}
          />
        </Field>
      </div>
      <Field
        label={t("stock.fields.quantity")}
        htmlFor="transfer-quantity"
        required
      >
        <Input
          inputMode="decimal"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          required
        />
      </Field>
    </DialogFrame>
  );
}

function CountDialog({
  store,
  onClose,
}: {
  store: Store;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [part, setPart] = useState("");
  const [counted, setCounted] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const amount = parseQuantity(counted);
  const save = useStockWrite(
    () => countStock({ part, store: store.id, counted: amount, note: "" }, key),
    onClose,
  );
  return (
    <DialogFrame
      title={t("stock.stores.countIn", { store: store.name })}
      onClose={onClose}
      onSubmit={() => part && amount && save.mutate()}
      pending={save.isPending}
    >
      <PartPicker value={part} onChange={setPart} />
      <Field
        label={t("stock.fields.counted")}
        htmlFor="count-quantity"
        required
        hint={t("stock.stores.countHint")}
      >
        <Input
          inputMode="decimal"
          value={counted}
          onChange={(event) => setCounted(event.target.value)}
          required
        />
      </Field>
    </DialogFrame>
  );
}

// Purchases ------------------------------------------------------------------------

function PurchasesTab() {
  const { t } = useTranslation();
  const { role } = useSession();
  const purchases = useQuery(purchasesQuery());
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const cancel = useStockWrite(
    () => cancelPurchase(cancelling ?? ""),
    () => setCancelling(null),
  );

  return (
    <section className="flex flex-col gap-3">
      {canWriteStock(role) && (
        <div className="flex justify-end">
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            {t("stock.purchases.add")}
          </Button>
        </div>
      )}
      {purchases.isPending ? (
        <TableSkeleton columns={4} rows={3} />
      ) : purchases.isError ? (
        <ListError
          message={errorMessage(purchases.error, t)}
          reference={supportReference(purchases.error)}
          onRetry={() => void purchases.refetch()}
        />
      ) : purchases.data.results.length === 0 ? (
        <p className="text-help text-subtle">{t("stock.purchases.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {purchases.data.results.map((purchase) => (
            <li
              key={purchase.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-card p-3"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-cell font-medium">
                  {purchase.supplier_name}
                  {purchase.document_no && (
                    <span className="ml-2 text-help text-muted-foreground">
                      {purchase.document_no}
                    </span>
                  )}
                </span>
                <span className="text-help text-muted-foreground">
                  {formatDate(purchase.date)} · {purchase.store_name} ·{" "}
                  {purchase.lines
                    .map(
                      (line) =>
                        `${formatQuantity(line.quantity)} ${line.part_name}`,
                    )
                    .join(", ")}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span
                  className={
                    purchase.cancelled_at
                      ? "text-cell text-muted-foreground line-through"
                      : "text-cell font-medium"
                  }
                >
                  {formatMoney(purchase.total)}
                </span>
                {purchase.cancelled_at ? (
                  <span className="text-help text-muted-foreground">
                    {t("stock.purchases.cancelled")}
                  </span>
                ) : (
                  canWriteStock(role) && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setCancelling(purchase.id)}
                    >
                      {t("stock.purchases.cancel")}
                    </Button>
                  )
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {adding && <PurchaseDialog onClose={() => setAdding(false)} />}
      <ConfirmDialog
        open={cancelling !== null}
        title={t("stock.purchases.cancelTitle")}
        body={t("stock.purchases.cancelBody")}
        confirmLabel={t("stock.purchases.cancel")}
        onConfirm={() => cancel.mutate()}
        onCancel={() => setCancelling(null)}
      />
    </section>
  );
}

interface LineDraft {
  part: string;
  quantity: string;
  cost: string;
}

function PurchaseDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const accounts = useQuery(
    ledgerAccountsQuery({
      kind: "supplier",
      is_active: "true",
      page_size: 100,
    }),
  );
  const parts = useQuery(partsQuery({ is_active: true }));
  const stores = useQuery(storesQuery());
  const [account, setAccount] = useState("");
  const [store, setStore] = useState("");
  const [date, setDate] = useState(todayIso());
  const [documentNo, setDocumentNo] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([
    { part: "", quantity: "1", cost: "" },
  ]);
  const [key] = useState(() => crypto.randomUUID());
  const ready = lines.filter(
    (line) =>
      line.part && parseQuantity(line.quantity) && parseQuantity(line.cost),
  );
  const save = useStockWrite(
    () =>
      recordPurchase(
        {
          account,
          ...(store ? { store } : {}),
          date,
          document_no: documentNo,
          note: "",
          lines: ready.map((line) => ({
            part: line.part,
            quantity: parseQuantity(line.quantity),
            unit_cost: parseQuantity(line.cost),
          })),
        },
        key,
      ),
    onClose,
  );
  const partOptions = (parts.data?.results ?? []).map((part) => ({
    value: part.id,
    label: `${part.code} · ${part.name}`,
  }));
  const update = (index: number, change: Partial<LineDraft>) =>
    setLines((current) =>
      current.map((line, at) => (at === index ? { ...line, ...change } : line)),
    );

  return (
    <Modal
      open
      onClose={onClose}
      label={t("stock.purchases.add")}
      className="max-w-2xl"
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (account && ready.length > 0) save.mutate();
        }}
      >
        <h2 className="text-cardtitle">{t("stock.purchases.add")}</h2>
        <p className="text-help text-muted-foreground">
          {t("stock.purchases.intro")}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label={t("stock.fields.supplier")}
            htmlFor="purchase-account"
            required
          >
            <SearchableSelect
              id="purchase-account"
              value={account}
              onChange={setAccount}
              required
              options={(accounts.data?.results ?? []).map((one) => ({
                value: one.id,
                label: one.name,
              }))}
            />
          </Field>
          <Field
            label={t("stock.fields.store")}
            htmlFor="purchase-store"
            hint={t("stock.purchases.storeHint")}
          >
            <SearchableSelect
              id="purchase-store"
              value={store}
              onChange={setStore}
              clearable
              options={(stores.data?.results ?? []).map((one) => ({
                value: one.id,
                label: one.name,
              }))}
            />
          </Field>
          <Field
            label={t("stock.fields.date")}
            htmlFor="purchase-date"
            required
          >
            <Input
              type="date"
              value={date}
              max={todayIso()}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </Field>
          <Field
            label={t("stock.fields.documentNo")}
            htmlFor="purchase-document"
          >
            <Input
              value={documentNo}
              maxLength={60}
              onChange={(event) => setDocumentNo(event.target.value)}
            />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-label">{t("stock.purchases.lines")}</legend>
          {lines.map((line, index) => (
            <div key={index} className="grid grid-cols-[1fr_5rem_7rem] gap-2">
              <SearchableSelect
                aria-label={t("stock.fields.part")}
                value={line.part}
                onChange={(part) => update(index, { part })}
                options={partOptions}
              />
              <Input
                aria-label={t("stock.fields.quantity")}
                inputMode="decimal"
                value={line.quantity}
                onChange={(event) =>
                  update(index, { quantity: event.target.value })
                }
              />
              <Input
                aria-label={t("stock.fields.unitCost")}
                placeholder={t("stock.fields.unitCost")}
                inputMode="decimal"
                value={line.cost}
                onChange={(event) =>
                  update(index, { cost: event.target.value })
                }
              />
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="self-start"
            onClick={() =>
              setLines((current) => [
                ...current,
                { part: "", quantity: "1", cost: "" },
              ])
            }
          >
            <Plus aria-hidden="true" />
            {t("stock.purchases.addLine")}
          </Button>
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={save.isPending || !account || ready.length === 0}
          >
            {t("common.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// Report ---------------------------------------------------------------------------

function ReportTab() {
  const { t } = useTranslation();
  const report = useQuery(stockReportQuery());
  if (report.isPending) return <TableSkeleton columns={4} rows={4} />;
  if (report.isError) {
    return (
      <ListError
        message={errorMessage(report.error, t)}
        reference={supportReference(report.error)}
        onRetry={() => void report.refetch()}
      />
    );
  }
  const { rows, total_value: total, critical_count: critical } = report.data;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-4 rounded-lg border border-border-subtle bg-card p-3">
        <span className="flex flex-col">
          <span className="text-help text-muted-foreground">
            {t("stock.report.value")}
          </span>
          <span className="text-cardtitle">{formatMoney(total)}</span>
        </span>
        <span className="flex flex-col">
          <span className="text-help text-muted-foreground">
            {t("stock.report.critical")}
          </span>
          <span
            className={
              critical > 0 ? "text-cardtitle text-warning" : "text-cardtitle"
            }
          >
            {critical}
          </span>
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="text-help text-subtle">{t("stock.parts.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-card">
          <table className="w-full text-cell">
            <thead className="text-left text-help text-muted-foreground">
              <tr>
                <th className="p-2">{t("stock.fields.part")}</th>
                <th className="p-2 text-right">{t("stock.report.onHand")}</th>
                <th className="p-2">{t("stock.report.byStore")}</th>
                <th className="p-2 text-right">
                  {t("stock.report.valueColumn")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.part} className="border-t border-border-subtle">
                  <td className="p-2">
                    {row.code} · {row.name}
                    {row.critical && (
                      <TriangleAlert
                        className="ml-1 inline size-3.5 text-warning"
                        aria-label={t("stock.critical")}
                      />
                    )}
                  </td>
                  <td className="tnum p-2 text-right">
                    {formatQuantity(row.quantity)}{" "}
                    {enumLabel("stock.unit", row.unit)}
                  </td>
                  <td className="p-2 text-help text-muted-foreground">
                    {row.stores
                      .map(
                        (one) =>
                          `${one.store_name}: ${formatQuantity(one.quantity)}`,
                      )
                      .join(" · ") || "—"}
                  </td>
                  <td className="tnum p-2 text-right">
                    {row.value ? formatMoney(row.value) : "—"}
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
