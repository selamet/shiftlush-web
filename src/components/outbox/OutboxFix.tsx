import { useState } from "react";
import { useTranslation } from "react-i18next";
import { todayIso } from "@/lib/date";
import { requeueEntry } from "@/lib/outbox";
import type { VisitOutboxEntry } from "@/lib/visit-outbox";
import { refusedFieldKeys } from "@/lib/visit";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";

/**
 * Correcting a visit the server refused, without typing it in again.
 *
 * What can be fixed here is what a person can see was wrong from the reason:
 * the day and the notes. The answers, the signatures and the photos travel
 * unchanged — they were taken at the lift and cannot be retaken from a desk.
 * A refusal about anything else still says which field it named, so the
 * person knows the record has to be entered again from the elevator.
 */
export function OutboxFix({
  entry,
  reason,
  onClose,
  onRequeued,
}: {
  entry: VisitOutboxEntry;
  reason: string;
  onClose: () => void;
  onRequeued: () => void;
}) {
  const { t } = useTranslation();
  const [visitDate, setVisitDate] = useState(entry.body.visit_date ?? todayIso());
  const [workNotes, setWorkNotes] = useState(entry.body.work_notes ?? "");
  const [saving, setSaving] = useState(false);
  const named = refusedFieldKeys(entry.error?.fields ?? []);

  return (
    <Modal open onClose={onClose} label={t("outbox.fix.title")} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setSaving(true);
          void requeueEntry(entry, { visit_date: visitDate, work_notes: workNotes })
            .then(onRequeued)
            .finally(() => setSaving(false));
        }}
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-cardtitle">{t("outbox.fix.title")}</h2>
          <p className="text-body text-warning">{reason}</p>
          {named.length > 0 && (
            <p className="text-help text-muted-foreground">
              {t("outbox.fix.fields", { fields: named.map((key) => t(key)).join(", ") })}
            </p>
          )}
          <p className="text-help text-muted-foreground">{t("outbox.fix.body")}</p>
        </div>
        <Field label={t("visit.fields.visitDate")} htmlFor="outbox-fix-date" bindChild={false}>
          <DatePicker
            id="outbox-fix-date"
            value={visitDate}
            max={todayIso()}
            onChange={(day) => setVisitDate(day || visitDate)}
          />
        </Field>
        <Field label={t("visit.fields.workNotes")} htmlFor="outbox-fix-notes">
          <Textarea
            id="outbox-fix-notes"
            rows={3}
            value={workNotes}
            onChange={(event) => setWorkNotes(event.target.value)}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? t("outbox.sending") : t("outbox.fix.resend")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
