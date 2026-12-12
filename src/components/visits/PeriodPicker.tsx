import { useTranslation } from "react-i18next";
import type { ChecklistTemplate } from "@/lib/visit";
import { Segmented } from "@/components/ui/segmented";

/**
 * Which form this visit is: the monthly one, or one of the longer ones that
 * include it.
 *
 * The server's suggestion is preselected by the caller and named here, so the
 * technician sees both what was picked and that it was picked for them — and
 * can change it, because the server only knows what was recorded, not what the
 * firm agreed with this building.
 */
export function PeriodPicker({
  template,
  value,
  onChange,
  error,
}: {
  template: ChecklistTemplate;
  value: string | null;
  onChange: (periodId: string) => void;
  error?: string;
}) {
  const { t } = useTranslation();
  const periods = [...template.periods].sort((one, other) => one.months - other.months);
  const suggested = periods.find((period) => period.id === template.suggested_period);

  return (
    <div className="flex flex-col gap-1.5">
      <Segmented
        name="checklist_period"
        label={t("visit.fields.period")}
        options={periods.map((period) => ({ value: period.id, label: period.name }))}
        value={value ?? undefined}
        onChange={onChange}
      />
      {error && <p className="text-help text-destructive">{error}</p>}
      {suggested && (
        <p className="text-help text-muted-foreground">
          {t("visit.periodSuggested", { name: suggested.name })}
        </p>
      )}
      {/* Said so nobody wonders why a lift that is years old is offered the
          short form: the longer ones are suggested from recorded history, and
          this lift has none yet. */}
      {template.periodic_history === false && periods.length > 1 && (
        <p className="text-help text-muted-foreground">{t("visit.noPeriodicHistory")}</p>
      )}
    </div>
  );
}
