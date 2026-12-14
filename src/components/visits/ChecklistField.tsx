import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { CheckCheck } from "lucide-react";
import type { MaintenanceChecklistResult } from "@/api/enums";
import { enumLabel } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  CHECKLIST_RESULTS,
  answeredCount,
  fillUnanswered,
  sectionItemIds,
  unfill,
  type Checklist,
  type FormSection,
} from "@/lib/visit";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Segmented, type SegmentedOption } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/field";

/** The id of the first segment of a row, so the form can move focus to it. */
export function checklistInputId(itemId: string): string {
  return `visit-check-${itemId}`;
}

/**
 * The firm's form for the chosen period: one section per period it includes,
 * each row a three-way answer, none of them answered.
 *
 * Controlled, unlike every other field in this product's forms, because the
 * answers decide what else is on screen: the counters, whether the save button
 * is live, and a note box under every row answered "no". None of that can
 * be read off an uncontrolled form without re-reading it on every tap.
 */
export function ChecklistField({
  sections,
  checklist,
  onChange,
  required,
}: {
  sections: readonly FormSection[];
  checklist: Checklist;
  onChange: (next: Checklist) => void;
  /** True when every row must be answered — a visit being recorded as complete. */
  required: boolean;
}) {
  const { t } = useTranslation();
  const ids = sectionItemIds(sections);
  const total = ids.length;
  const answered = answeredCount(ids, checklist);
  // Undo runs seconds later, from a toast, against whatever the list has
  // become by then — not against the list as it was when the button was tapped.
  const latest = useRef(checklist);
  latest.current = checklist;

  const options: SegmentedOption<MaintenanceChecklistResult>[] =
    CHECKLIST_RESULTS.map((value) => ({
      value,
      label: enumLabel("visit.checklistResult", value),
      // Green and amber, so a filled list reads at a glance: a column of
      // green with the rows somebody has to come back for standing out of it.
      tone:
        value === "attention_needed"
          ? "warning"
          : value === "ok"
            ? "success"
            : "default",
    }));

  function answer(id: string, result: MaintenanceChecklistResult) {
    // The note survives a change of answer and back again: a technician who
    // taps "Evet" by mistake on a row they had written about should not lose
    // what they wrote. Only what is visible is sent — see `buildVisitBody`.
    onChange({
      ...checklist,
      [id]: { result, note: checklist[id]?.note ?? "" },
    });
  }

  function note(id: string, text: string) {
    const current = checklist[id];
    if (!current) return;
    onChange({ ...checklist, [id]: { ...current, note: text } });
  }

  function markOk(rowIds: readonly string[]) {
    const { next, filled } = fillUnanswered(rowIds, checklist);
    if (filled.length === 0) return;
    onChange(next);
    toast.success(t("visit.markedRestOk", { count: filled.length }), {
      action: {
        label: t("common.undo"),
        onClick: () => onChange(unfill(latest.current, filled)),
      },
    });
  }

  // Numbered across the whole form, not per section: "row forty-one" is how
  // two technicians talk about it over the phone, as they did with the paper.
  let number = 0;

  return (
    <section
      className="flex flex-col gap-3"
      aria-labelledby="visit-checklist-title"
    >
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
        <span
          aria-live="polite"
          className={cn(
            "tnum shrink-0 rounded-full px-2.5 py-0.5 text-label",
            total > 0 && answered === total
              ? "bg-success-bg text-success"
              : "bg-muted text-muted-foreground",
          )}
        >
          {t("visit.answeredCount", { answered, total })}
        </span>
      </div>

      {/* The same number as the badge, as a length: how far down the list. */}
      <div
        aria-hidden="true"
        className="h-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-300",
            total > 0 && answered === total ? "bg-success" : "bg-primary",
          )}
          style={{ width: total > 0 ? `${(answered / total) * 100}%` : "0%" }}
        />
      </div>

      {sections.map((section) => {
        const sectionIds = section.items.map((item) => item.id);
        const done = answeredCount(sectionIds, checklist);
        return (
          <div key={section.key} className="flex flex-col gap-2">
            {/* Stays under the top bar while its rows scroll, so the button
                that answers the rest of the section is never a scroll away. */}
            <div className="sticky top-0 z-[5] -mx-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-background/95 px-1 py-1.5 backdrop-blur">
              <h3 className="flex items-baseline gap-2 text-label text-foreground">
                {section.name}
                <span className="tnum font-normal text-muted-foreground">
                  {t("visit.answeredCount", {
                    answered: done,
                    total: sectionIds.length,
                  })}
                </span>
              </h3>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={done === sectionIds.length}
                onClick={() => markOk(sectionIds)}
              >
                <CheckCheck />
                {t(done === 0 ? "visit.markAllOk" : "visit.markRestOk")}
              </Button>
            </div>

            <ol className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border-subtle bg-card">
              {section.items.map((item) => {
                number += 1;
                const current = checklist[item.id];
                const attention = current?.result === "attention_needed";
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "flex flex-col gap-2 px-3 py-2.5",
                      attention && "border-l-[3px] border-l-warning",
                    )}
                  >
                    <Segmented
                      name={`check-${item.id}`}
                      label={`${number}. ${item.label}`}
                      options={options}
                      value={current?.result}
                      onChange={(result) => answer(item.id, result)}
                      firstInputId={checklistInputId(item.id)}
                      layout="inline"
                    />
                    {attention && (
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor={`visit-note-${item.id}`}
                          className="text-help text-muted-foreground"
                        >
                          {item.requiresNote
                            ? t("visit.attentionNoteRequired")
                            : t("visit.attentionNote")}
                        </label>
                        <Textarea
                          id={`visit-note-${item.id}`}
                          rows={2}
                          required={item.requiresNote}
                          invalid={
                            item.requiresNote && !(current?.note ?? "").trim()
                          }
                          value={current?.note ?? ""}
                          onChange={(event) =>
                            note(item.id, event.target.value)
                          }
                          placeholder={t("visit.attentionNotePlaceholder")}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </section>
  );
}
