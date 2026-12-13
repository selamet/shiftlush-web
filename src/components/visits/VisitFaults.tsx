import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { TriangleAlert, Wrench } from "lucide-react";
import type { MaintenanceVisit } from "@/api/queries";
import { enumLabel } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

/**
 * What came of a visit's attention answers: the faults opened from it, and for
 * the office, the step that opens one.
 *
 * Opened by a person, never by itself: most such answers are a bulb or a
 * missing sign, and the office is the one who knows which are worth a fault.
 * The form starts filled — the lift, the flagged answers — and says where it
 * came from, so the fault and the visit stay linked.
 */
export function VisitFaults({
  visit,
  attention,
  canOpen,
}: {
  visit: MaintenanceVisit;
  attention: number;
  canOpen: boolean;
}) {
  const { t } = useTranslation();
  const opened = visit.opened_faults ?? [];
  if (attention === 0 && opened.length === 0) return null;

  return (
    <div className="mb-3 flex flex-col gap-2 rounded-lg border border-warning p-3">
      {attention > 0 && (
        <p className="flex items-center gap-1.5 text-body text-warning">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          {t("visit.attentionSummary", { count: attention })}
        </p>
      )}
      {opened.length > 0 && (
        <ul className="flex flex-col gap-1 text-body">
          {opened.map((fault) => (
            <li key={fault.id} className="flex flex-wrap items-center gap-2">
              <Wrench className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Link to="/faults/$id" params={{ id: fault.id }} className="font-mono text-primary hover:underline">
                {fault.reference}
              </Link>
              <span className="text-help text-muted-foreground">{enumLabel("fault.status", fault.status)}</span>
            </li>
          ))}
        </ul>
      )}
      {canOpen && attention > 0 && (
        <Link
          to="/elevators/$id/faults/new"
          params={{ id: visit.elevator }}
          search={{ visit: visit.id }}
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "self-start")}
        >
          <Wrench aria-hidden="true" />
          {opened.length > 0 ? t("visit.faults.openAnother") : t("visit.faults.open")}
        </Link>
      )}
    </div>
  );
}
