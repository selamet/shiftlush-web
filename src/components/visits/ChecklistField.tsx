import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { CheckCheck } from "lucide-react";
import type { MaintenanceChecklistItem, MaintenanceChecklistResult } from "@/api/enums";
import { enumLabel } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  CHECKLIST_ITEMS,
  CHECKLIST_RESULTS,
  answeredCount,
  fillUnanswered,
  unfill,
  type Checklist,
} from "@/lib/visit";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Segmented, type SegmentedOption } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/field";

/** The id of the first segment of a row, so the form can move focus to it. */
export function checklistInputId(item: MaintenanceChecklistItem): string {
  return `visit-check-${item}`;
}

/**
 * The sixteen rows, each a three-way answer, none of them answered.
 *
 * Controlled, unlike every other field in this product's forms, because the
 * answers decide what else is on screen: the counter, whether the save button
 * is live, and a note box under every row marked "attention needed". None of
 * that can be read off an uncontrolled form without re-reading it on every tap.
 */
export function ChecklistField({
  checklist,
  onChange,
  required,
}: {
  checklist: Checklist;
  onChange: (next: Checklist) => void;
  /** True when every row must be answered — a visit being recorded as complete. */
  required: boolean;
}) {
  const { t } = useTranslation();
  const answered = answeredCount(checklist);
  const total = CHECKLIST_ITEMS.length;
  // Undo runs seconds later, from a toast, against whatever the list has
  // become by then — not against the list as it was when the button was tapped.
  const latest = useRef(checklist);
  latest.current = checklist;

  const options: SegmentedOption<MaintenanceChecklistResult>[] = CHECKLIST_RESULTS.map(
    (value) => ({
      value,
      label: enumLabel("visit.checklistResult", value),
      // Green and amber, so a filled list reads at a glance: a column of
      // green with the rows somebody has to come back for standing out of it.
      tone: value === "attention_needed" ? "warning" : value === "ok" ? "success" : "default",
    }),
  );

  function answer(item: MaintenanceChecklistItem, result: MaintenanceChecklistResult) {
    // The note survives a change of answer and back again: a technician who
    // taps "OK" by mistake on a row they had written about should not lose
    // what they wrote. Only what is visible is sent — see `buildVisitBody`.
    onChange({ ...checklist, [item]: { result, note: checklist[item]?.note ?? "" } });
  }

  function note(item: MaintenanceChecklistItem, text: string) {
    const current = checklist[item];
    if (!current) return;
    onChange({ ...checklist, [item]: { ...current, note: text } });
  }

  function markRestOk() {
    const { next, filled } = fillUnanswered(checklist);
    if (filled.length === 0) return;
    onChange(next);
    toast.success(t("visit.markedRestOk", { count: filled.length }), {
      action: {
        label: t("common.undo"),
        onClick: () => onChange(unfill(latest.current, filled)),
      },
    });
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="visit-checklist-title">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="visit-checklist-title" className="text-cardtitle">
          {t("visit.checklist")}
          {!required && (
            <span className="ml-2 text-help font-normal text-muted-foreground">
              {t("common.optional")}
            </span>
          )}
        </h2>
        {/* Live, so a screen reader hears the count move as rows are answered
            rather than having to go looking for it. Polite: it must never talk
            over the label of the row the person just moved to. */}
        <div className="flex items-center gap-2">
          <span
            aria-live="polite"
            className={cn(
              "tnum shrink-0 rounded-full px-2.5 py-0.5 text-label",
              answered === total ? "bg-success-bg text-success" : "bg-muted text-muted-foreground",
            )}
          >
            {t("visit.answeredCount", { answered, total })}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={answered === total}
            onClick={markRestOk}
          >
            <CheckCheck />
            {t(answered === 0 ? "visit.markAllOk" : "visit.markRestOk")}
          </Button>
        </div>
      </div>

      {/* The same number as the badge, as a length: how far down the list. */}
      <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-300",
            answered === total ? "bg-success" : "bg-primary",
          )}
          style={{ width: `${(answered / total) * 100}%` }}
        />
      </div>

      <ol className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border-subtle bg-card">
        {CHECKLIST_ITEMS.map((item, index) => {
          const current = checklist[item];
          const attention = current?.result === "attention_needed";
          return (
            <li
              key={item}
              className={cn(
                "flex flex-col gap-2 px-3 py-2.5",
                attention && "border-l-[3px] border-l-warning",
              )}
            >
              <Segmented
                name={`check-${item}`}
                // Numbered, because "the ninth one" is how two technicians
                // talk about a row over the phone.
                label={`${index + 1}. ${enumLabel("visit.checklistItem", item)}`}
                options={options}
                value={current?.result}
                onChange={(result) => answer(item, result)}
                firstInputId={checklistInputId(item)}
                layout="inline"
              />
              {attention && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`visit-note-${item}`} className="text-help text-muted-foreground">
                    {t("visit.attentionNote")}
                  </label>
                  <Textarea
                    id={`visit-note-${item}`}
                    rows={2}
                    value={current?.note ?? ""}
                    onChange={(event) => note(item, event.target.value)}
                    placeholder={t("visit.attentionNotePlaceholder")}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
