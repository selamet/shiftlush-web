import { useTranslation } from "react-i18next";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import {
  visitAttachmentsQuery,
  visitFormPdf,
  visitKeys,
  visitQuery,
  type MaintenanceVisit,
} from "@/api/queries";
import { toDisplay } from "@/lib/date";
import { formatDateTime } from "@/lib/format";
import { enumLabel } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { FieldCollectButton } from "@/components/ledger/FieldCollectButton";
import { DocumentShareCard } from "@/components/documents/DocumentShareCard";
import { PartsUsedCard } from "@/components/stock/PartsUsedCard";
import { PrintSlipButton } from "@/components/printing/PrintSlipButton";
import { buildVisitSlip } from "@/components/printing/slip-builders";
import { cn } from "@/lib/utils";
import {
  attentionCount,
  canCorrectVisits,
  canReadVisits,
  groupAnswers,
  timeOfDay,
} from "@/lib/visit";
import { VisitCorrection } from "@/components/visits/VisitCorrection";
import { VisitFaults } from "@/components/visits/VisitFaults";
import { isOffice } from "@/lib/faults";
import type { Role } from "@/components/layout/nav-config";
import { AttachmentsPanel } from "@/components/attachments/AttachmentsPanel";
import {
  SignatureBlock,
  TechnicianSignatureBlock,
} from "@/components/visits/VisitSignature";
import { FileOffer } from "@/components/billing/FileOffer";
import { Alert } from "@/components/ui/alert";
import { DetailSkeleton, DetailError } from "@/components/list/ListStates";
import {
  ChecklistResultChip,
  VisitStatusChip,
} from "@/components/ui/status-chip";
import { VisitsRestricted } from "@/components/visits/VisitsRestricted";

/**
 * Who may add a photo to this visit.
 *
 * The office roles may add to any visit. A technician may add to their own and
 * no one else's — a photo is evidence attached to a statement, and it belongs
 * to the person who made the statement. Mirrors the server's rule; the server
 * still decides, and a refusal is shown as it explained it.
 */
function canAddPhotos(
  role: Role | null,
  userId: string | null,
  visit: MaintenanceVisit,
) {
  if (role === "owner" || role === "admin" || role === "operations")
    return true;
  return (
    role === "technician" && userId !== null && visit.technician === userId
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border-subtle bg-card p-4 md:p-5">
      <h2 className="mb-2 text-cardtitle">{title}</h2>
      {children}
    </section>
  );
}

/** Free text as the technician typed it, line breaks kept; a dash when nothing was. */
function Prose({ text }: { text: string }) {
  if (!text.trim()) return <p className="text-body text-subtle">—</p>;
  return <p className="whitespace-pre-wrap break-words text-body">{text}</p>;
}

/**
 * One recorded visit: what was found, what was done, and the photos.
 *
 * Read-only for everyone. Correcting a visit is an owner's or admin's act on
 * the server and no screen offers it yet; until one does, a page with no edit
 * control is the honest one.
 *
 * Also where a visit's photos are retried. The form sends them after the visit
 * exists, and a photo that failed there — a dropped connection in a machine
 * room — is added again here, against a record that is already safe.
 */
export function VisitDetailScreen() {
  const { t } = useTranslation();
  const { id } = useParams({ strict: false }) as { id?: string };
  const { role, userId, companyName } = useSession();
  const queryClient = useQueryClient();
  const search = useSearch({ strict: false }) as { photosSkipped?: unknown };
  // Set by the visit form when the server refused some of the photos sent with
  // this visit. Narrowed rather than trusted: it arrives in the address bar.
  const photosSkipped = Array.isArray(search.photosSkipped)
    ? search.photosSkipped.filter(
        (name): name is string => typeof name === "string",
      )
    : [];
  const visitId = id ?? "";
  const canRead = canReadVisits(role);

  const query = useQuery({
    ...visitQuery(visitId),
    enabled: canRead && Boolean(visitId),
  });
  const photos = useQuery({
    ...visitAttachmentsQuery(visitId),
    enabled: canRead && Boolean(visitId),
  });

  if (!canRead) return <VisitsRestricted />;
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError || !query.data) {
    return (
      <DetailError
        error={query.error}
        onRetry={() => void query.refetch()}
        back={{ to: "/maintenance-visits", labelKey: "visit.title" }}
      />
    );
  }

  const visit = query.data;
  const attention = attentionCount(visit.items);
  // As the form laid them out: by section, in the order copied onto each row
  // when it was answered. A visit from before the firm's form reads the same
  // way, under the one section the server gave its sixteen rows.
  const groups = groupAnswers(visit.items);
  const started = timeOfDay(visit.started_at);
  const finished = timeOfDay(visit.finished_at);

  const facts: Array<[string, React.ReactNode]> = [
    [
      t("visit.fields.visitDate"),
      <span className="tnum">{toDisplay(visit.visit_date)}</span>,
    ],
    [t("visit.fields.technician"), visit.technician_name || "—"],
    [t("visit.fields.status"), <VisitStatusChip value={visit.status} />],
    [t("visit.fields.period"), visit.period_name || "—"],
    [
      t("visit.fields.times"),
      <span className="tnum">
        {started || finished ? `${started || "—"} – ${finished || "—"}` : "—"}
      </span>,
    ],
    [
      t("visit.fields.driveType"),
      visit.drive_type
        ? enumLabel("elevator.driveType", visit.drive_type)
        : "—",
    ],
    [
      t("visit.fields.serialNumber"),
      <span className="font-mono tnum">{visit.serial_number || "—"}</span>,
    ],
    [
      t("visit.fields.checked"),
      <span className="tnum">{visit.items.length}</span>,
    ],
    [
      t("visit.fields.recordedAt"),
      <span className="tnum">{formatDateTime(visit.created_at)}</span>,
    ],
  ];
  // F3: what the building thought of it, when they said.
  if (visit.rating !== null) {
    facts.push([
      t("visit.rating.shown"),
      <span className="tnum">
        {visit.rating} / 5
        {visit.rating_comment ? ` · ${visit.rating_comment}` : ""}
      </span>,
    ]);
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-col gap-1.5">
        <nav className="flex flex-wrap items-center gap-1.5 text-help text-muted-foreground">
          <Link to="/maintenance-visits" className="hover:underline">
            {t("visit.title")}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <Link
            to="/elevators/$id"
            params={{ id: visit.elevator }}
            className="hover:underline"
          >
            {visit.elevator_name}
          </Link>
        </nav>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-title">
            {t("visit.detailTitle", { date: toDisplay(visit.visit_date) })}
          </h1>
          <VisitStatusChip value={visit.status} />
        </div>
        <Link
          to="/elevators/$id"
          params={{ id: visit.elevator }}
          className="self-start text-body text-primary hover:underline"
        >
          {visit.elevator_name}
        </Link>
        {/* The visit as the paper it replaces, for the file or the building.
            Only a completed visit has one: the form is a statement that the
            work was done. */}
        <FieldCollectButton
          customer={{ id: visit.customer, name: visit.customer_name }}
          visit={visit.id}
          label={visit.elevator_name}
        />
        {canCorrectVisits(role) && (
          <div className="mt-1">
            <VisitCorrection key={visit.updated_at} visit={visit} />
          </div>
        )}
        {visit.status === "completed" && (
          <div className="mt-1">
            <FileOffer
              label={t("visit.formPdf")}
              filename={t("visit.formPdfName", { date: visit.visit_date })}
              fetchFile={() => visitFormPdf(visit.id)}
              canOpen
            />
          </div>
        )}
        {visit.status === "completed" && (
          <>
            <PrintSlipButton
              build={() =>
                buildVisitSlip(
                  { t, client: queryClient, role, companyName },
                  visit,
                )
              }
            />
            <DocumentShareCard record={{ visit: visit.id }} />
          </>
        )}
      </div>
      {/* F4: parts used on the visit come out of the technician's van. */}
      <PartsUsedCard job={{ visit: visit.id }} />

      {/* Up here rather than beside the photos: it is what the person arriving
          from the form most needs to know, and the photos are a scroll away. */}
      {photosSkipped.length > 0 && (
        <Alert
          tone="warning"
          block
          title={t("visit.photosSkipped", { count: photosSkipped.length })}
        >
          <p>{photosSkipped.join(", ")}</p>
          <p className="text-help">{t("visit.photosSkippedHint")}</p>
        </Alert>
      )}

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border-subtle bg-border-subtle sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 bg-card p-3">
            <span className="text-help text-muted-foreground">{label}</span>
            <span className="text-body">{value}</span>
          </div>
        ))}
      </section>

      {/* The reason a visit did not go to plan is the first thing anyone opening
          it needs, so it sits above the checklist rather than among the notes. */}
      {visit.status !== "completed" && (
        <Section title={t("visit.fields.statusNote")}>
          <Prose text={visit.status_note} />
        </Section>
      )}

      <Section title={t("visit.checklist")}>
        <VisitFaults
          visit={visit}
          attention={attention}
          canOpen={isOffice(role)}
        />
        {visit.items.length === 0 ? (
          <p className="text-body text-subtle">{t("visit.checklistEmpty")}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map((group) => (
              <div key={group.section} className="flex flex-col">
                {group.section && (
                  <h3 className="flex items-baseline gap-2 border-b border-border pb-1 text-label text-muted-foreground">
                    {group.section}
                    <span className="tnum font-normal">
                      {group.items.length}
                    </span>
                  </h3>
                )}
                <ul className="flex flex-col">
                  {group.items.map((row) => {
                    const flagged = row.result === "attention_needed";
                    return (
                      <li
                        key={row.id}
                        className={cn(
                          "flex flex-col gap-1 border-b border-border-subtle py-2.5 last:border-0",
                          // The rows somebody has to act on, marked the way the
                          // form marked them while they were being answered.
                          flagged &&
                            "-mx-2 rounded-md border-l-[3px] border-l-warning bg-warning-bg/40 px-2",
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span
                            className={cn(
                              "text-cell",
                              flagged && "font-medium",
                            )}
                          >
                            {row.label}
                          </span>
                          <ChecklistResultChip value={row.result} />
                        </div>
                        {row.note?.trim() && (
                          <p className="whitespace-pre-wrap break-words text-help text-muted-foreground">
                            {row.note}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title={t("visit.fields.riskNotes")}>
        <Prose text={visit.risk_notes} />
      </Section>

      <Section title={t("visit.fields.partsReplaced")}>
        <Prose text={visit.parts_replaced} />
      </Section>

      <Section title={t("visit.fields.workNotes")}>
        <Prose text={visit.work_notes} />
      </Section>

      <Section title={t("visit.technicianSignature.title")}>
        <TechnicianSignatureBlock
          visit={visit}
          image={photos.data?.results.find(
            (file) => file.category === "technician_signature",
          )}
        />
      </Section>

      <Section title={t("visit.signature.title")}>
        <SignatureBlock
          visit={visit}
          image={photos.data?.results.find(
            (file) => file.category === "signature",
          )}
        />
      </Section>

      <Section title={t("visit.photos")}>
        <AttachmentsPanel
          objectType="maintenance_visit"
          objectId={visit.id}
          // The signatures have their own blocks above, and no delete button.
          attachments={(photos.data?.results ?? []).filter(
            (file) =>
              file.category !== "signature" &&
              file.category !== "technician_signature",
          )}
          invalidateKey={visitKeys.attachments(visit.id)}
          canWrite={canAddPhotos(role, userId, visit)}
          // A visit holds photos and nothing else; a "which sort of document"
          // picker here would be a question with one right answer.
          fixedCategory="photo"
        />
      </Section>
    </div>
  );
}
