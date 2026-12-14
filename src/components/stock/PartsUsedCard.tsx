import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Plus, Undo2 } from "lucide-react";
import { errorMessage } from "@/api/errors";
import {
  partsQuery,
  recordPartUse,
  stockKeys,
  takeBack,
  usagesQuery,
  type Job,
} from "@/api/stock-queries";
import { formatMoney } from "@/lib/format";
import { enumLabel } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import {
  canReadStock,
  canUseParts,
  formatQuantity,
  parseQuantity,
} from "@/lib/stock";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { SearchableSelect } from "@/components/ui/searchable-select";

/**
 * Parts used on a fault or a visit (F4). Out of the user's van, else the main
 * store; on a fault their total becomes its parts amount. A part added by
 * mistake is taken back into its store.
 */
export function PartsUsedCard({
  job,
  locked = false,
}: {
  job: Job;
  locked?: boolean;
}) {
  const { t } = useTranslation();
  const { role } = useSession();
  const queryClient = useQueryClient();
  const allowed = canReadStock(role);
  const usages = useQuery({ ...usagesQuery(job), enabled: allowed });
  const [adding, setAdding] = useState(false);
  const editable = canUseParts(role) && !locked;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: stockKeys.all }),
      queryClient.invalidateQueries({
        queryKey: "fault" in job ? ["faults"] : ["maintenance-visits"],
      }),
    ]);
  const remove = useMutation({
    mutationFn: (id: string) => takeBack(id),
    onSuccess: refresh,
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  if (!allowed) return null;
  const rows = usages.data?.results ?? [];
  if (rows.length === 0 && !editable) return null;

  return (
    <section
      className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-card p-3"
      aria-labelledby="parts-used-title"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="parts-used-title"
          className="flex items-center gap-2 text-cardtitle"
        >
          <Package className="size-4" aria-hidden="true" />
          {t("stock.used.title")}
        </h2>
        {editable && !adding && (
          <Button size="xs" variant="secondary" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            {t("stock.used.add")}
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-help text-muted-foreground">
          {t("stock.used.empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex items-center justify-between gap-2 py-1.5"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-cell">
                  {formatQuantity(row.quantity)}{" "}
                  {enumLabel("stock.unit", row.unit)} · {row.part_name}
                </span>
                <span className="text-help text-muted-foreground">
                  {[
                    row.part_code,
                    row.store_name,
                    row.unit_price ? formatMoney(row.unit_price) : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              {editable && (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={remove.isPending}
                  aria-label={t("stock.used.takeBack", { part: row.part_name })}
                  onClick={() => remove.mutate(row.id)}
                >
                  <Undo2 aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <AddPart job={job} onDone={() => setAdding(false)} onSaved={refresh} />
      )}
    </section>
  );
}

function AddPart({
  job,
  onDone,
  onSaved,
}: {
  job: Job;
  onDone: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const parts = useQuery(partsQuery({ is_active: true }));
  const [part, setPart] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [key] = useState(() => crypto.randomUUID());
  const amount = parseQuantity(quantity);
  const save = useMutation({
    mutationFn: () => recordPartUse(job, part, amount, key),
    onSuccess: async () => {
      await onSaved();
      onDone();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  return (
    <form
      className="flex flex-col gap-2 border-t border-border-subtle pt-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (part && amount && Number(amount) > 0) save.mutate();
      }}
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_8rem]">
        <Field label={t("stock.fields.part")} htmlFor="used-part" required>
          <SearchableSelect
            id="used-part"
            value={part}
            onChange={setPart}
            required
            placeholder={t("stock.used.pickPart")}
            options={(parts.data?.results ?? []).map((one) => ({
              value: one.id,
              label: `${one.code} · ${one.name}`,
              hint: `${formatQuantity(one.on_hand ?? "0")} ${enumLabel("stock.unit", one.unit ?? "piece")}`,
            }))}
          />
        </Field>
        <Field
          label={t("stock.fields.quantity")}
          htmlFor="used-quantity"
          required
        >
          <Input
            inputMode="decimal"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            invalid={!amount}
            required
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={save.isPending || !part || !amount}
        >
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
