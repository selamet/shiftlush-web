import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { errorMessage, supportReference } from "@/api/errors";
import { checkInsQuery, type CheckInVerdict } from "@/api/checkin-queries";
import { canReadCheckIns } from "@/lib/check-in";
import { formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Segmented } from "@/components/ui/segmented";

type Show = CheckInVerdict | "all";

/** A distance a person reads: metres up to a kilometre, then kilometres. */
function distance(metres: number | null | undefined): string {
  if (metres == null) return "—";
  return metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1)} km`;
}

/**
 * F10, the check-in list: where each visit was recorded and each fault arrived
 * at, against the building. Away first, since that is what the office acts on.
 */
export function CheckInsScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canReadCheckIns(role);
  const [show, setShow] = useState<Show>("away");
  const query = useQuery({
    ...checkInsQuery(show === "all" ? {} : { verdict: show }),
    enabled: allowed,
  });

  if (!allowed) return <PlanRestricted titleKey="checkIns.restricted" />;
  const rows = query.data?.results ?? [];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-title">{t("checkIns.title")}</h1>
        <p className="text-help text-muted-foreground">{t("checkIns.intro")}</p>
      </div>
      <Segmented
        name="check-in-show"
        label={t("checkIns.show")}
        labelHidden
        layout="inline"
        options={[
          { value: "away", label: t("checkIns.verdicts.away") },
          { value: "unknown", label: t("checkIns.verdicts.unknown") },
          { value: "on_site", label: t("checkIns.verdicts.on_site") },
          { value: "all", label: t("checkIns.all") },
        ]}
        value={show}
        onChange={setShow}
      />
      {query.isPending ? (
        <TableSkeleton columns={4} rows={4} />
      ) : query.isError ? (
        <ListError
          message={errorMessage(query.error, t)}
          reference={supportReference(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : rows.length === 0 ? (
        <p className="text-help text-subtle">{t("checkIns.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-card p-3"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-cell font-medium">
                  {row.user_name} · {row.building_name} / {row.elevator_name}
                </span>
                <span className="text-help text-muted-foreground">
                  {row.visit ? t("checkIns.subjects.visit") : t("checkIns.subjects.fault")} ·{" "}
                  {formatDate(row.recorded_at)}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <MapPin
                  aria-hidden="true"
                  className={row.verdict === "away" ? "size-4 text-destructive" : "size-4 text-muted-foreground"}
                />
                <span className="tnum text-cell">{distance(row.distance_m)}</span>
                <span className="text-help text-muted-foreground">
                  {t(`checkIns.verdicts.${row.verdict}`)} · ±{row.accuracy_m} m
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
