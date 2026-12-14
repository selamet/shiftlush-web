import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  archiveTemplateItem,
  archiveTemplatePeriod,
  checklistTemplateKeys,
  checklistTemplateQuery,
  createTemplateItem,
  createTemplatePeriod,
  reorderTemplateItems,
  updateTemplateItem,
  updateTemplatePeriod,
  type TemplateItem,
  type TemplatePeriod,
} from "@/api/queries";
import { errorMessage } from "@/api/errors";
import {
  canEditChecklistTemplate,
  parseMonths,
  reorderIds,
} from "@/lib/checklist-template";
import { useSession } from "@/lib/session";
import { enumLabel } from "@/lib/i18n";
import {
  ItemRulesDialog,
  type ItemRules,
} from "@/components/checklist/ItemRulesDialog";
import { toast } from "@/lib/toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/field";
import { DetailSkeleton } from "@/components/list/ListStates";

/**
 * The firm's maintenance form: its periods and the rows under each.
 *
 * Every change is saved as it is made — a row renamed, moved, archived — and
 * none of them reaches back into a visit already recorded: a visit keeps the
 * wording it was answered under. That is why nothing here is deleted, only
 * archived, and why the screen can afford to have no "save" button.
 */
export function ChecklistTemplateSettings() {
  const { t } = useTranslation();
  const { role } = useSession();
  const template = useQuery(checklistTemplateQuery());
  const canEdit = canEditChecklistTemplate(role);

  if (template.isPending) return <DetailSkeleton />;
  if (template.isError || !template.data) {
    return (
      <Alert tone="error" block title={t("visit.formLoadFailed")}>
        <p>{errorMessage(template.error, t)}</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-2"
          onClick={() => void template.refetch()}
        >
          {t("common.retry")}
        </Button>
      </Alert>
    );
  }

  const periods = [...template.data.periods].sort(
    (one, other) => one.months - other.months,
  );
  // F5: the areas already used anywhere on the form, offered when an item is given one.
  const areas = [
    ...new Set(
      periods
        .flatMap((period) => period.items.map((item) => item.category ?? ""))
        .filter(Boolean),
    ),
  ];

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-body text-muted-foreground">
        {t("formTemplate.intro")}
      </p>
      {!canEdit && (
        <Alert tone="info" title={t("formTemplate.readOnlyForRole")} />
      )}

      {periods.map((period) => (
        <PeriodCard
          key={period.id}
          period={period}
          areas={areas}
          canEdit={canEdit}
          // The last period cannot go: a firm with no form cannot record a visit.
          canArchive={periods.length > 1}
        />
      ))}

      {canEdit && <AddPeriod />}
    </div>
  );
}

/** Every write here ends the same way: the form is read again, a refusal is said. */
function useTemplateWrite<Input>(
  write: (input: Input) => Promise<unknown>,
  done?: () => void,
) {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: checklistTemplateKeys.all });
      done?.();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
}

function PeriodCard({
  period,
  areas,
  canEdit,
  canArchive,
}: {
  period: TemplatePeriod;
  areas: readonly string[];
  canEdit: boolean;
  canArchive: boolean;
}) {
  const { t } = useTranslation();
  const items = [...period.items].sort((one, other) => one.order - other.order);
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [newLabel, setNewLabel] = useState("");

  const rename = useTemplateWrite(
    (name: string) => updateTemplatePeriod(period.id, { name }),
    () => setRenaming(false),
  );
  const archive = useTemplateWrite(
    () => archiveTemplatePeriod(period.id),
    () => {
      setConfirming(false);
      toast.success(t("formTemplate.periodArchived", { name: period.name }));
    },
  );
  const add = useTemplateWrite(
    (label: string) => createTemplateItem({ period: period.id, label }),
    () => setNewLabel(""),
  );
  const reorder = useTemplateWrite((ids: string[]) =>
    reorderTemplateItems(period.id, ids),
  );

  function move(index: number, by: -1 | 1) {
    const ids = reorderIds(items, index, index + by);
    if (ids) reorder.mutate(ids);
  }

  return (
    <section className="flex flex-col rounded-lg border border-border-subtle bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-3 py-2.5">
        {renaming ? (
          <InlineEdit
            label={t("formTemplate.periodName")}
            initial={period.name}
            maxLength={60}
            pending={rename.isPending}
            onSave={(name) => rename.mutate(name)}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <>
            <h2 className="flex flex-wrap items-baseline gap-x-2 text-cardtitle">
              {period.name}
              <span className="tnum text-help font-normal text-muted-foreground">
                {t("formTemplate.periodMeta", {
                  months: period.months,
                  count: items.length,
                })}
              </span>
            </h2>
            {canEdit && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-label={t("formTemplate.renamePeriod", {
                    name: period.name,
                  })}
                  onClick={() => setRenaming(true)}
                >
                  <Pencil />
                </Button>
                {canArchive && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    aria-label={t("formTemplate.archivePeriod", {
                      name: period.name,
                    })}
                    onClick={() => setConfirming(true)}
                  >
                    <Archive />
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </header>

      {items.length === 0 ? (
        <p className="px-3 py-3 text-body text-subtle">
          {t("formTemplate.noItems")}
        </p>
      ) : (
        <ol className="flex flex-col divide-y divide-border-subtle">
          {items.map((item, index) => (
            <ItemRow
              key={item.id}
              item={item}
              number={index + 1}
              canEdit={canEdit}
              isFirst={index === 0}
              isLast={index === items.length - 1}
              moving={reorder.isPending}
              onMove={(by) => move(index, by)}
              areas={areas}
            />
          ))}
        </ol>
      )}

      {canEdit && (
        <form
          className="flex items-center gap-2 border-t border-border-subtle px-3 py-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            const label = newLabel.trim();
            if (label && !add.isPending) add.mutate(label);
          }}
        >
          <Input
            aria-label={t("formTemplate.newItem", { name: period.name })}
            placeholder={t("formTemplate.newItemPlaceholder")}
            value={newLabel}
            maxLength={300}
            onChange={(event) => setNewLabel(event.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={!newLabel.trim() || add.isPending}
          >
            <Plus />
            {t("formTemplate.addItem")}
          </Button>
        </form>
      )}

      <ConfirmDialog
        open={confirming}
        title={t("formTemplate.archivePeriodTitle", { name: period.name })}
        body={t("formTemplate.archivePeriodBody")}
        confirmLabel={t("formTemplate.archive")}
        onConfirm={() => archive.mutate(undefined)}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}

function ItemRow({
  item,
  number,
  canEdit,
  isFirst,
  isLast,
  moving,
  onMove,
  areas,
}: {
  areas: readonly string[];
  item: TemplateItem;
  number: number;
  canEdit: boolean;
  isFirst: boolean;
  isLast: boolean;
  moving: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const saveRules = useTemplateWrite(
    (rules: ItemRules) => updateTemplateItem(item.id, rules),
    () => setRulesOpen(false),
  );
  const rename = useTemplateWrite(
    (label: string) => updateTemplateItem(item.id, { label }),
    () => setEditing(false),
  );
  // No confirmation: the row is one tap from being typed back in, and visits
  // that answered it keep it.
  const archive = useTemplateWrite(
    () => archiveTemplateItem(item.id),
    () => toast.success(t("formTemplate.itemArchived")),
  );

  if (editing) {
    return (
      <li className="px-3 py-2">
        <InlineEdit
          label={t("formTemplate.itemLabel")}
          initial={item.label}
          maxLength={300}
          pending={rename.isPending}
          onSave={(label) => rename.mutate(label)}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className="flex items-center gap-2 px-3 py-2">
      <span className="tnum w-6 shrink-0 text-help text-muted-foreground">
        {number}.
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-words text-cell">{item.label}</span>
        {/* F5: the rules, said in a line rather than hidden behind the button. */}
        {(item.category ||
          item.requires_note ||
          (item.drive_types ?? []).length > 0) && (
          <span className="text-help text-muted-foreground">
            {[
              item.category,
              item.requires_note ? t("formTemplate.rules.noteShort") : "",
              (item.drive_types ?? [])
                .map((value) => enumLabel("elevator.driveType", value))
                .join(", "),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      </span>
      {rulesOpen && (
        <ItemRulesDialog
          item={item}
          areas={areas}
          pending={saveRules.isPending}
          onSave={(rules) => saveRules.mutate(rules)}
          onClose={() => setRulesOpen(false)}
        />
      )}
      {canEdit && (
        <div className="flex shrink-0 items-center">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={isFirst || moving}
            aria-label={t("formTemplate.moveUp", { label: item.label })}
            onClick={() => onMove(-1)}
          >
            <ArrowUp />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={isLast || moving}
            aria-label={t("formTemplate.moveDown", { label: item.label })}
            onClick={() => onMove(1)}
          >
            <ArrowDown />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label={t("formTemplate.editItem", { label: item.label })}
            onClick={() => setEditing(true)}
          >
            <Pencil />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label={t("formTemplate.rules.open", { label: item.label })}
            onClick={() => setRulesOpen(true)}
          >
            <SlidersHorizontal />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={archive.isPending}
            aria-label={t("formTemplate.archiveItem", { label: item.label })}
            onClick={() => archive.mutate(undefined)}
          >
            <Archive />
          </Button>
        </div>
      )}
    </li>
  );
}

/** One line of text edited in place: Enter saves, Escape leaves it as it was. */
function InlineEdit({
  label,
  initial,
  maxLength,
  pending,
  onSave,
  onCancel,
}: {
  label: string;
  initial: string;
  maxLength: number;
  pending: boolean;
  onSave: (value: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initial);
  const trimmed = value.trim();

  return (
    <form
      className="flex w-full items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!trimmed || pending) return;
        if (trimmed === initial) onCancel();
        else onSave(trimmed);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    >
      <Input
        aria-label={label}
        value={value}
        maxLength={maxLength}
        autoFocus
        onChange={(event) => setValue(event.target.value)}
      />
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        disabled={!trimmed || pending}
        aria-label={t("common.save")}
      >
        <Check />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t("common.cancel")}
        onClick={onCancel}
      >
        <X />
      </Button>
    </form>
  );
}

function AddPeriod() {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [months, setMonths] = useState("");
  const parsed = parseMonths(months);
  const add = useTemplateWrite(
    (body: { name: string; months: number }) => createTemplatePeriod(body),
    () => {
      setName("");
      setMonths("");
    },
  );

  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-dashed border-border px-3 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim() || parsed === null || add.isPending) return;
        add.mutate({ name: name.trim(), months: parsed });
      }}
    >
      <h2 className="text-cardtitle">{t("formTemplate.addPeriodTitle")}</h2>
      <p className="text-help text-muted-foreground">
        {t("formTemplate.addPeriodHint")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-48 flex-1">
          <Input
            aria-label={t("formTemplate.periodName")}
            placeholder={t("formTemplate.periodNamePlaceholder")}
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="w-28">
          <Input
            aria-label={t("formTemplate.periodMonths")}
            placeholder={t("formTemplate.periodMonthsPlaceholder")}
            inputMode="numeric"
            value={months}
            maxLength={2}
            invalid={months !== "" && parsed === null}
            onChange={(event) => setMonths(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={!name.trim() || parsed === null || add.isPending}
        >
          <Plus />
          {t("formTemplate.addPeriod")}
        </Button>
      </div>
    </form>
  );
}
