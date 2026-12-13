import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "@tanstack/react-router";
import { Pencil, Trash2 } from "lucide-react";
import {
  deleteVisit,
  elevatorKeys,
  planKeys,
  updateVisit,
  visitKeys,
  type MaintenanceVisit,
  type VisitCorrection as VisitCorrectionBody,
} from "@/api/queries";
import { todayIso } from "@/lib/date";
import { useSubmit } from "@/lib/form";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";

/**
 * The owner's and admin's corrections to a recorded visit: its day and notes,
 * or the whole record when it should not exist (typed twice, the wrong lift).
 *
 * The answers and signatures are not offered here. They are what the building
 * signed for, and a correction that rewrote them would make the signature say
 * something nobody signed.
 */
export function VisitCorrection({ visit }: { visit: MaintenanceVisit }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [draft, setDraft] = useState<Required<VisitCorrectionBody>>({
    visit_date: visit.visit_date,
    work_notes: visit.work_notes ?? "",
    status_note: visit.status_note ?? "",
  });
  const today = todayIso();

  // The day decides which month's plan row the visit closes and when the lift
  // is next due, so the plan and the lift are refetched with it.
  const invalidate = [visitKeys.all, elevatorKeys.all, planKeys.all];

  const save = useSubmit<VisitCorrectionBody, MaintenanceVisit>({
    mutationFn: (body) => updateVisit(visit.id, body),
    invalidate,
    onSuccess: () => {
      setEditing(false);
      toast.success(t("visit.correction.saved"));
    },
  });

  const remove = useSubmit<Record<string, never>, void>({
    mutationFn: () => deleteVisit(visit.id),
    invalidate,
    onSuccess: () => {
      toast.success(t("visit.correction.deleted"));
      void navigate({ to: "/maintenance-visits" });
    },
    onError: () => setDeleting(false),
  });

  function openEdit() {
    setDraft({
      visit_date: visit.visit_date,
      work_notes: visit.work_notes ?? "",
      status_note: visit.status_note ?? "",
    });
    setEditing(true);
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={openEdit}>
          <Pencil />
          {t("visit.correction.edit")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={remove.state.pending}
          onClick={() => setDeleting(true)}
        >
          <Trash2 />
          {t("visit.correction.delete")}
        </Button>
      </div>

      {editing && (
        <Modal
          open
          onClose={() => setEditing(false)}
          label={t("visit.correction.editTitle")}
          className="max-w-lg"
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              save.submit(draft);
            }}
          >
            <div className="flex flex-col gap-1">
              <h2 className="text-cardtitle">{t("visit.correction.editTitle")}</h2>
              <p className="text-help text-muted-foreground">{t("visit.correction.editBody")}</p>
            </div>
            <Field
              label={t("visit.fields.visitDate")}
              htmlFor="correct-date"
              bindChild={false}
              error={save.state.fields.visit_date}
            >
              <DatePicker
                id="correct-date"
                value={draft.visit_date}
                max={today}
                invalid={Boolean(save.state.fields.visit_date)}
                onChange={(day) => setDraft({ ...draft, visit_date: day || visit.visit_date })}
              />
            </Field>
            <Field
              label={t("visit.fields.workNotes")}
              htmlFor="correct-work-notes"
              error={save.state.fields.work_notes}
            >
              <Textarea
                id="correct-work-notes"
                rows={3}
                value={draft.work_notes}
                onChange={(event) => setDraft({ ...draft, work_notes: event.target.value })}
              />
            </Field>
            {visit.status !== "completed" && (
              <Field
                label={t("visit.fields.statusNote")}
                htmlFor="correct-status-note"
                error={save.state.fields.status_note}
              >
                <Textarea
                  id="correct-status-note"
                  rows={2}
                  value={draft.status_note}
                  onChange={(event) => setDraft({ ...draft, status_note: event.target.value })}
                />
              </Field>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" size="sm" disabled={save.state.pending}>
                {save.state.pending ? t("common.saving") : t("common.save")}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      <ConfirmDialog
        open={deleting}
        weight="heavy"
        title={t("visit.correction.deleteTitle")}
        body={t("visit.correction.deleteBody")}
        consequences={[
          t("visit.correction.deletePlan"),
          t("visit.correction.deleteDue"),
        ]}
        confirmLabel={t("visit.correction.delete")}
        onConfirm={() => remove.submit({})}
        onCancel={() => setDeleting(false)}
      />
    </>
  );
}
