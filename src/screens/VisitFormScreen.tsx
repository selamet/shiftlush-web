import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  CloudOff,
  Loader2,
  QrCode,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  checklistTemplateQuery,
  elevatorKeys,
  elevatorQuery,
  visitKeys,
  visitListQuery,
  visitTechniciansQuery,
  type Elevator,
  type MaintenanceVisitWrite,
} from "@/api/queries";
import { allOf, type MaintenanceVisitStatus } from "@/api/enums";
import type { components } from "@/api/generated";
import { errorMessage } from "@/api/errors";
import { formValues, useIdempotencyKey, useSubmit } from "@/lib/form";
import { toDisplay, todayIso } from "@/lib/date";
import { enumLabel } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { canWriteContracts } from "@/lib/contract";
import {
  addEntry,
  attemptEntry,
  discardEntry,
  type OutboxEntry,
  type OutboxProgress,
} from "@/lib/outbox";
import { uploadRefusal } from "@/lib/upload";
import { sendVisit, type VisitOutboxEntry } from "@/lib/visit-outbox";
import { cn } from "@/lib/utils";
import {
  MAX_VISIT_PHOTOS,
  VISIT_STATUSES,
  buildVisitBody,
  canRecordVisits,
  firstUnanswered,
  formSections,
  missingNotes,
  nowTimeOfDay,
  picksVisitDate,
  sameDayVisitParams,
  sectionItemIds,
  submitBlocker,
  visitBlocker,
  type Checklist,
} from "@/lib/visit";
import { DetailSkeleton, DetailError } from "@/components/list/ListStates";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Segmented } from "@/components/ui/segmented";
import {
  ChecklistField,
  checklistInputId,
} from "@/components/visits/ChecklistField";
import { VisitsRestricted } from "@/components/visits/VisitsRestricted";
import {
  SignatureStep,
  TechnicianSignatureStep,
} from "@/components/visits/SignatureStep";
import { PeriodPicker } from "@/components/visits/PeriodPicker";
import type { SignaturePadHandle } from "@/components/visits/SignaturePad";
import {
  EMPTY_SIGNATURE,
  signatureBlocker,
  signatureFields,
  technicianSignatureBlocker,
  type SignatureAnswer,
} from "@/lib/signature";

/**
 * Photo types the form takes. The server's list minus PDF: this picker opens
 * the camera, and a PDF is not a photo of anything.
 */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Bound to the contract's enum, so a fourth drive type is a compile error here. */
const DRIVE_TYPES = allOf<components["schemas"]["DriveTypeEnum"]>()([
  "geared_electric",
  "gearless_electric",
  "hydraulic",
]);

/** Fields this form draws. A server error naming any other has to be said at the top. */
const DRAWN_FIELDS = new Set([
  "technician",
  "status",
  "status_note",
  "work_notes",
  "parts_replaced",
  "signature_status",
  "signer_name",
  "signer_role",
  "checklist_period",
  "started_at",
  "finished_at",
  "risk_notes",
  "drive_type",
  "serial_number",
]);

interface Photo {
  id: string;
  file: File;
  /** An object URL for the thumbnail; revoked when the photo leaves. */
  preview: string;
}

/**
 * What became of a submission that the server did not refuse.
 *
 * `sent` — the visit exists, with whatever photos the server took. `queued` —
 * the connection did not hold, and the whole thing is on this device, waiting
 * for the background drain. A refusal is neither: it is thrown, so the form
 * shows it the way every form here shows a refusal.
 */
type Delivery =
  | { kind: "sent"; recordId: string; photosSkipped: string[] }
  | { kind: "queued" };

function delivered(progress: OutboxProgress): Delivery {
  return {
    kind: "sent",
    recordId: progress.recordId as string,
    photosSkipped: progress.photosSkipped ?? [],
  };
}

/**
 * Recording a maintenance visit against one elevator.
 *
 * Mobile first and one column at every width, because the person filling it in
 * is standing next to the lift: phone in one hand, gloves on, often in a dim
 * machine room. Everything is a large target, the checklist is answered with
 * the thumb, and the save button sits at the bottom of the screen where that
 * thumb already is.
 *
 * This screen only decides whether the form can be drawn at all — the role,
 * the record, the contract. The form itself is below, mounted once those are
 * settled, so its idempotency key and its date are minted exactly once for
 * exactly one visit.
 */
export function VisitFormScreen() {
  const { t } = useTranslation();
  const { id } = useParams({ strict: false }) as { id?: string };
  const { role } = useSession();
  const elevatorId = id ?? "";
  const allowed = canRecordVisits(role);

  const query = useQuery({
    ...elevatorQuery(elevatorId),
    enabled: allowed && Boolean(elevatorId),
  });

  if (!allowed) return <VisitsRestricted />;
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError || !query.data) {
    return (
      <DetailError
        error={query.error}
        onRetry={() => void query.refetch()}
        back={{ to: "/elevators", labelKey: "elevator.title" }}
      />
    );
  }

  const elevator = query.data;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-1.5">
        <nav className="flex flex-wrap items-center gap-1.5 text-help text-muted-foreground">
          <Link to="/elevators" className="hover:underline">
            {t("elevator.title")}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <Link
            to="/elevators/$id"
            params={{ id: elevator.id }}
            className="hover:underline"
          >
            {elevator.name}
          </Link>
          <ChevronRight className="size-3" aria-hidden="true" />
          <span className="text-foreground">{t("visit.record")}</span>
        </nav>
        <h1 className="text-title">{t("visit.record")}</h1>
        <p className="flex flex-wrap items-center gap-x-2 text-help text-muted-foreground">
          <span className="text-body text-foreground">{elevator.name}</span>
          <span className="font-mono tnum">{elevator.registration_number}</span>
          <span>·</span>
          <span>{elevator.building_name}</span>
        </p>
      </div>

      {visitBlocker(elevator) === null && elevator.current_contract ? (
        <VisitForm
          elevator={elevator}
          contractId={elevator.current_contract.id}
        />
      ) : (
        // Reached by a stale link or a contract that ended since the elevator
        // page was opened. Said plainly, with the way back, instead of a form
        // the server will refuse at the end.
        <div className="flex flex-col gap-3">
          <Alert
            tone="warning"
            title={t(
              visitBlocker(elevator) === "draft"
                ? canWriteContracts(role)
                  ? "visit.contractDraft"
                  : "visit.contractDraftAskOffice"
                : "visit.noContract",
            )}
          />
          {visitBlocker(elevator) === "draft" &&
            elevator.current_contract &&
            canWriteContracts(role) && (
              <Link
                to="/contracts/$id"
                params={{ id: elevator.current_contract.id }}
                className="self-start text-help text-primary hover:underline"
              >
                {t("visit.openContract")}
              </Link>
            )}
          <Link
            to="/elevators/$id"
            params={{ id: elevator.id }}
            className={cn(
              buttonVariants({ variant: "secondary", size: "lg" }),
              "self-start",
            )}
          >
            {t("visit.backToElevator")}
          </Link>
        </div>
      )}
    </div>
  );
}

function VisitForm({
  elevator,
  contractId,
}: {
  elevator: Elevator;
  contractId: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { role, fullName, userId } = useSession();
  const idempotencyKey = useIdempotencyKey();
  // Today where the technician is standing, fixed when the form opens. Not
  // re-read at submit: a form opened at 23:55 and sent at 00:05 records the
  // visit on the day it happened, and a retry after midnight must send the
  // same body the first attempt did or the idempotency key no longer matches.
  const [visitDate, setVisitDate] = useState(() => todayIso());
  const today = useMemo(() => todayIso(), []);
  const choosesDate = picksVisitDate(role);
  // Another visit to this lift on the same day is almost always the same visit
  // typed twice — once from the phone, once from the paper. Said before saving,
  // not refused: two visits in a day is rare but real (a callback after lunch).
  const sameDay = useQuery({
    ...visitListQuery(sameDayVisitParams(elevator.id, visitDate)),
    enabled: Boolean(visitDate),
  });
  const sameDayVisit = sameDay.data?.results[0];

  const [status, setStatus] = useState<MaintenanceVisitStatus>("completed");
  const [checklist, setChecklist] = useState<Checklist>({});
  // The firm's form, and which lift this is, so the answer also says which
  // period is due. Fetched with the form and never refetched under it: the
  // rows a technician is half way down must not move because the office saved
  // an edit.
  const template = useQuery({
    ...checklistTemplateQuery(elevator.id),
    staleTime: Infinity,
    refetchOnReconnect: false,
  });
  // Null until somebody chooses; the suggestion stands in until then, so a
  // technician who agrees with it never touches the picker.
  const [chosenPeriod, setChosenPeriod] = useState<string | null>(null);
  const periodId = chosenPeriod ?? template.data?.suggested_period ?? null;
  const [driveType, setDriveType] = useState<string>(elevator.drive_type ?? "");
  // F5: grouped by area, and only the rows for this lift's drive type.
  const sections = useMemo(
    () =>
      template.data ? formSections(template.data, periodId, driveType) : [],
    [template.data, periodId, driveType],
  );
  const rowIds = useMemo(() => sectionItemIds(sections), [sections]);
  // When the form opened is when the work started, near enough, and it is one
  // field fewer to fill in with gloves on. Editable, like the paper.
  const [startedAt, setStartedAt] = useState(() => nowTimeOfDay());
  const [finishedAt, setFinishedAt] = useState("");
  // The end time an empty field was given at the first press of save, kept so
  // a second press sends the same body under the same idempotency key.
  const stampedFinish = useRef("");
  const technicianPad = useRef<SignaturePadHandle>(null);
  const technicianImage = useRef<Blob | null>(null);
  const [technicianInk, setTechnicianInk] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoNotice, setPhotoNotice] = useState<string[]>([]);
  const [queued, setQueued] = useState(false);
  const [signature, setSignature] = useState<SignatureAnswer>(EMPTY_SIGNATURE);
  const pad = useRef<SignaturePadHandle>(null);
  // Read off the pad at the press of the button and carried to the outbox with
  // the photos; a ref, because `deliver` runs after the state of that render.
  const signatureImage = useRef<Blob | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  /**
   * The submission, held in memory, for a browser with no outbox to hold it.
   *
   * Private browsing on some phones refuses IndexedDB outright. The form then
   * sends directly, as it did before the outbox existed — and keeps what that
   * send achieved here, so pressing save again after a dropped connection
   * resumes the same submission under the same keys instead of starting over.
   */
  const memoryEntry = useRef<VisitOutboxEntry | null>(null);

  // Revoked on the way out. Each preview holds the decoded photo in memory, and
  // four phone photos are tens of megabytes on a device that has little to spare.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const held = previews.current;
    return () => {
      for (const url of held) URL.revokeObjectURL(url);
    };
  }, []);

  // Every office role names the technician; a technician is the technician.
  // The list is not asked for on their phone, where it would be a request for
  // a picker that is never drawn.
  const namesTechnician = role !== "technician";
  const technicians = useQuery({
    ...visitTechniciansQuery(),
    enabled: namesTechnician,
  });

  /**
   * Saved first, sent second.
   *
   * The visit goes into this device's outbox before a single byte is sent, so
   * a connection that drops mid-send loses nothing: the outbox resends it, under
   * the same key, when the signal comes back. Then one attempt is made here, so
   * the usual case — a working connection — ends on the new record exactly as
   * it did before, and a refusal is said next to the field that caused it.
   *
   * A refusal is taken back out of the outbox. The person is still on the form,
   * which is where it gets fixed; a copy waiting in the outbox as well would be
   * the same visit in two places, one of them wrong.
   */
  async function deliver(body: MaintenanceVisitWrite): Promise<Delivery> {
    const draft = {
      // The form's idempotency key. Never a new one: it is what makes every
      // later attempt, from here or from the outbox, the same submission.
      id: idempotencyKey,
      userId: userId ?? "",
      kind: "maintenance-visit" as const,
      label: elevator.name,
      body,
      photos: [
        ...photos.map((photo) => ({
          name: photo.file.name,
          type: photo.file.type,
          blob: photo.file as Blob,
        })),
        // Last, after the photos: the visit and its evidence first, then what
        // the building said about it.
        ...(signatureImage.current
          ? [
              {
                name: "imza.png",
                type: "image/png",
                blob: signatureImage.current,
                category: "signature" as const,
              },
            ]
          : []),
        ...(technicianImage.current
          ? [
              {
                name: "teknisyen-imza.png",
                type: "image/png",
                blob: technicianImage.current,
                category: "technician_signature" as const,
              },
            ]
          : []),
      ],
    };

    let entry: OutboxEntry | null = null;
    if (userId && typeof indexedDB !== "undefined") {
      entry = await addEntry(draft).catch(() => null);
    }

    if (entry) {
      const attempt = await attemptEntry(entry, sendVisit);
      if (attempt.outcome === "sent") {
        // The form tells the person about any skipped photo itself, on the
        // visit it opens next, so the outbox does not need to keep the note.
        await discardEntry(entry.id).catch(() => undefined);
        return delivered(attempt.progress);
      }
      if (attempt.outcome === "queued") return { kind: "queued" };
      await discardEntry(entry.id).catch(() => undefined);
      throw attempt.error;
    }

    // No outbox on this browser: a direct send. The visit's answers are taken
    // afresh each press until it exists; after that only its photos are left.
    const held: VisitOutboxEntry = memoryEntry.current?.progress.recordId
      ? memoryEntry.current
      : {
          ...draft,
          createdAt: Date.now(),
          state: "pending",
          attempts: 0,
          nextAttemptAt: 0,
          progress: { photosDone: 0 },
        };
    memoryEntry.current = held;
    await sendVisit(held, async (progress) => {
      held.progress = progress;
    });
    return delivered(held.progress);
  }

  const { submit, state } = useSubmit<MaintenanceVisitWrite, Delivery>({
    mutationFn: deliver,
    // The elevator as well as the visits: the server moves its maintenance
    // dates on every completed visit, and the page this form returns to shows
    // them. Harmless when the visit was only queued.
    invalidate: [visitKeys.all, elevatorKeys.detail(elevator.id)],
    onSuccess: (result) => {
      if (result.kind === "queued") {
        setQueued(true);
        return;
      }
      void navigate({
        to: "/maintenance-visits/$id",
        params: { id: result.recordId },
        // Said on arrival, by name. A photo the server would not take is not
        // retried — it would be refused again — so this is the one moment the
        // person can find out and add a better one.
        search:
          result.photosSkipped.length > 0
            ? { photosSkipped: result.photosSkipped }
            : {},
      });
    },
  });

  function addPhotos(files: FileList | null) {
    if (!files) return;
    const notices: string[] = [];
    const room = MAX_VISIT_PHOTOS - photos.length;
    const added: Photo[] = [];
    for (const file of Array.from(files)) {
      const refusal = uploadRefusal(file, PHOTO_TYPES);
      if (refusal) {
        notices.push(
          `${file.name}: ${refusal === "type" ? t("visit.photoType") : t("visit.photoTooLarge")}`,
        );
        continue;
      }
      if (added.length >= room) {
        notices.push(t("visit.photoLimit", { count: MAX_VISIT_PHOTOS }));
        break;
      }
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      added.push({
        id: crypto.randomUUID(),
        file,
        preview,
      });
    }
    setPhotos((current) => [...current, ...added]);
    setPhotoNotice(notices);
  }

  function removePhoto(photo: Photo) {
    URL.revokeObjectURL(photo.preview);
    previews.current.delete(photo.preview);
    setPhotos((current) => current.filter((one) => one.id !== photo.id));
    setPhotoNotice([]);
  }

  function goToFirstUnanswered() {
    const item = firstUnanswered(rowIds, checklist);
    if (!item) return;
    const input = document.getElementById(checklistInputId(item));
    // Focus moves the keyboard and the screen reader there; the scroll is for
    // the sighted thumb, centred so the row is not hidden under the sticky bar.
    input?.focus({ preventScroll: true });
    input
      ?.closest("li")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  if (queued) return <QueuedState elevatorId={elevator.id} />;

  const blocker = submitBlocker(
    status,
    periodId,
    rowIds,
    checklist,
    missingNotes(sections, checklist),
  );
  const signatureMissing = signatureBlocker(status, signature);
  const signsOwnWork = role === "technician" && Boolean(periodId);
  const technicianSignatureMissing = technicianSignatureBlocker(
    status,
    role,
    periodId,
    technicianInk,
  );
  const timesInvalid = Boolean(
    startedAt && finishedAt && finishedAt < startedAt,
  );
  // The server's refusal wins; failing that, a list that never arrived is said
  // where the empty picker is rather than left to look like a firm with no
  // technicians.
  const technicianError =
    state.fields.technician ??
    (technicians.isError ? errorMessage(technicians.error, t) : undefined);
  const needsReason = status !== "completed";
  // Errors on fields this form does not draw — the elevator, the contract, the
  // date, or the technician when a technician is signed in. Left to the field
  // map they would be shown nowhere and the form would simply refuse.
  const orphaned = Object.entries(state.fields)
    .filter(
      ([field]) =>
        !DRAWN_FIELDS.has(field) ||
        (field === "technician" && !namesTechnician),
    )
    .map(([, message]) => message);

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={async (event) => {
        event.preventDefault();
        if (
          blocker ||
          signatureMissing ||
          technicianSignatureMissing ||
          timesInvalid ||
          state.pending
        ) {
          return;
        }
        const values = formValues(event.currentTarget);
        signatureImage.current =
          signature.choice === "signed"
            ? ((await pad.current?.toBlob()) ?? null)
            : null;
        const technicianSigned = signsOwnWork && technicianInk;
        technicianImage.current = technicianSigned
          ? ((await technicianPad.current?.toBlob()) ?? null)
          : null;
        if (!finishedAt && !stampedFinish.current) {
          // Never before the start: a form opened at 09:10 with the start typed
          // back to 09:30 by mistake must not produce an end the server refuses.
          const now = nowTimeOfDay();
          stampedFinish.current =
            startedAt && now < startedAt ? startedAt : now;
        }
        submit({
          ...buildVisitBody({
            elevatorId: elevator.id,
            contractId,
            role,
            technicianId: values.technician,
            visitDate,
            status,
            statusNote: values.status_note,
            workNotes: values.work_notes,
            partsReplaced: values.parts_replaced,
            riskNotes: values.risk_notes,
            periodId,
            sections,
            templateLoadedAt: template.data?.loaded_at,
            startedAt,
            finishedAt: finishedAt || stampedFinish.current,
            driveType,
            serialNumber: values.serial_number,
            technicianSigned:
              technicianSigned && Boolean(technicianImage.current),
            checklist,
          }),
          ...signatureFields(signature, new Date().toISOString()),
        });
      }}
    >
      {/* A failure that names no field is a toast (see useSubmit). What is
          left here is the rare field error with no field on screen. */}
      {orphaned.length > 0 && (
        <Alert tone="error" block title={orphaned[0]}>
          {orphaned.length > 1 && <p>{orphaned.slice(1).join(" ")}</p>}
        </Alert>
      )}

      {/* The facts the form fills in by itself, shown so nobody has to wonder
          which day or which contract this will be recorded against. */}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border-subtle bg-border-subtle">
        <div className="flex flex-col gap-0.5 bg-card p-3">
          <dt className="text-help text-muted-foreground">
            {choosesDate ? (
              <label htmlFor="visit-date">{t("visit.fields.visitDate")}</label>
            ) : (
              t("visit.fields.visitDate")
            )}
          </dt>
          <dd className="tnum text-body">
            {choosesDate ? (
              <DatePicker
                id="visit-date"
                value={visitDate}
                max={today}
                onChange={(day) => setVisitDate(day || today)}
              />
            ) : (
              toDisplay(visitDate)
            )}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 bg-card p-3">
          <dt className="text-help text-muted-foreground">
            {t("visit.fields.contract")}
          </dt>
          <dd className="font-mono tnum text-body">
            {elevator.current_contract?.contract_number}
          </dd>
        </div>
        {!namesTechnician && (
          <div className="col-span-2 flex flex-col gap-0.5 bg-card p-3">
            <dt className="text-help text-muted-foreground">
              {t("visit.fields.technician")}
            </dt>
            <dd className="text-body">{fullName}</dd>
          </div>
        )}
      </dl>

      {sameDayVisit && (
        <Alert tone="warning" block title={t("visit.sameDayTitle")}>
          <p>
            {t("visit.sameDayBody", { date: toDisplay(visitDate) })}{" "}
            <Link
              to="/maintenance-visits/$id"
              params={{ id: sameDayVisit.id }}
              className="font-medium underline"
            >
              {t("visit.sameDayOpen")}
            </Link>
          </p>
        </Alert>
      )}

      {namesTechnician && (
        <Field
          label={t("visit.fields.technician")}
          htmlFor="visit-technician"
          required
          error={technicianError}
          bindChild={false}
        >
          <SearchableSelect
            id="visit-technician"
            name="technician"
            required
            disabled={technicians.isPending}
            invalid={Boolean(technicianError)}
            placeholder={t("visit.selectTechnician")}
            aria-describedby={
              technicianError ? "visit-technician-error" : undefined
            }
            options={(technicians.data ?? []).map((technician) => ({
              value: technician.id,
              label: technician.name,
            }))}
          />
        </Field>
      )}

      <div className="flex flex-col gap-2">
        <Segmented
          name="status"
          label={t("visit.fields.status")}
          options={VISIT_STATUSES.map((value) => ({
            value,
            label: enumLabel("visit.status", value),
          }))}
          value={status}
          onChange={setStatus}
        />
        {state.fields.status && (
          <p className="text-help text-destructive">{state.fields.status}</p>
        )}
      </div>

      {needsReason && (
        <Field
          label={t("visit.fields.statusNote")}
          htmlFor="visit-status-note"
          required
          hint={
            status === "access_denied"
              ? t("visit.statusNoteHintDenied")
              : t("visit.statusNoteHint")
          }
          error={state.fields.status_note}
        >
          <Textarea
            name="status_note"
            required
            rows={3}
            invalid={Boolean(state.fields.status_note)}
          />
        </Field>
      )}

      {/* The head of the paper form: when, and which lift by its own plate. */}
      <div className="grid grid-cols-2 gap-3">
        <Field
          label={t("visit.fields.startedAt")}
          htmlFor="visit-started-at"
          error={state.fields.started_at}
        >
          <Input
            id="visit-started-at"
            type="time"
            value={startedAt}
            invalid={Boolean(state.fields.started_at)}
            onChange={(event) => setStartedAt(event.target.value)}
          />
        </Field>
        <Field
          label={t("visit.fields.finishedAt")}
          htmlFor="visit-finished-at"
          error={
            state.fields.finished_at ??
            (timesInvalid ? t("visit.timesInvalid") : undefined)
          }
        >
          <Input
            id="visit-finished-at"
            type="time"
            value={finishedAt}
            invalid={Boolean(state.fields.finished_at) || timesInvalid}
            onChange={(event) => setFinishedAt(event.target.value)}
          />
        </Field>
        <p className="col-span-2 -mt-1 text-help text-muted-foreground">
          {t("visit.finishedAtHint")}
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <Segmented
            name="drive_type"
            label={t("visit.fields.driveType")}
            options={DRIVE_TYPES.map((value) => ({
              value,
              label: enumLabel("elevator.driveType", value),
            }))}
            value={
              (driveType || undefined) as
                (typeof DRIVE_TYPES)[number] | undefined
            }
            onChange={setDriveType}
          />
          {state.fields.drive_type && (
            <p className="text-help text-destructive">
              {state.fields.drive_type}
            </p>
          )}
        </div>
        <Field
          label={t("visit.fields.serialNumber")}
          htmlFor="visit-serial-number"
          error={state.fields.serial_number}
        >
          <Input
            id="visit-serial-number"
            name="serial_number"
            defaultValue={elevator.serial_number ?? ""}
            maxLength={100}
            autoComplete="off"
            invalid={Boolean(state.fields.serial_number)}
          />
        </Field>
      </div>

      {template.isPending && (
        <div
          className="h-24 animate-pulse rounded-lg bg-muted"
          role="status"
          aria-label={t("common.loading")}
        />
      )}
      {/* Standing, with its retry: without the form there is nothing to fill
          in, and a notice that faded would leave a page that just stops. */}
      {template.isError && (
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
      )}
      {template.data && (
        <>
          <PeriodPicker
            template={template.data}
            value={periodId}
            onChange={setChosenPeriod}
            error={state.fields.checklist_period}
          />
          {periodId && sections.length === 0 ? (
            <Alert tone="info" block title={t("visit.formEmpty")} />
          ) : (
            <ChecklistField
              sections={sections}
              checklist={checklist}
              onChange={setChecklist}
              required={!needsReason}
            />
          )}
        </>
      )}

      <Field
        label={t("visit.fields.riskNotes")}
        htmlFor="visit-risk-notes"
        hint={t("visit.riskNotesHint")}
        error={state.fields.risk_notes}
      >
        <Textarea
          name="risk_notes"
          rows={3}
          invalid={Boolean(state.fields.risk_notes)}
        />
      </Field>

      <Field
        label={t("visit.fields.partsReplaced")}
        htmlFor="visit-parts"
        hint={t("visit.partsReplacedHint")}
        error={state.fields.parts_replaced}
      >
        <Textarea
          name="parts_replaced"
          rows={2}
          invalid={Boolean(state.fields.parts_replaced)}
        />
      </Field>

      <Field
        label={t("visit.fields.workNotes")}
        htmlFor="visit-work-notes"
        error={state.fields.work_notes}
      >
        <Textarea
          name="work_notes"
          rows={3}
          invalid={Boolean(state.fields.work_notes)}
        />
      </Field>

      <section
        className="flex flex-col gap-2"
        aria-labelledby="visit-photos-title"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="visit-photos-title" className="text-cardtitle">
            {t("visit.photos")}
            <span className="ml-2 text-help font-normal text-muted-foreground">
              {t("common.optional")}
            </span>
          </h2>
          <span className="tnum text-help text-muted-foreground">
            {photos.length}/{MAX_VISIT_PHOTOS}
          </span>
        </div>
        {/* `capture` asks a phone for the rear camera rather than the gallery,
            which is where a photo of a worn rope comes from. A desktop browser
            ignores it and opens the file picker. */}
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          className="hidden"
          onChange={(event) => {
            addPhotos(event.target.files);
            // Cleared so the same photo chosen twice still fires a change.
            event.target.value = "";
          }}
        />
        {photos.length > 0 && (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {photos.map((photo, index) => (
              <li
                key={photo.id}
                className="relative overflow-hidden rounded-md border border-border"
              >
                <img
                  src={photo.preview}
                  alt={t("visit.photoAlt", { index: index + 1 })}
                  className="aspect-square w-full object-cover"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label={t("visit.removePhoto", { index: index + 1 })}
                  className="absolute right-1 top-1 h-control-lg w-control-lg pointer-coarse:h-control-lg pointer-coarse:w-control-lg"
                  onClick={() => removePhoto(photo)}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {photos.length < MAX_VISIT_PHOTOS && (
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="self-start"
            onClick={() => photoInput.current?.click()}
          >
            <Camera aria-hidden="true" />
            {t("visit.addPhoto")}
          </Button>
        )}
        {photoNotice.map((notice) => (
          <p key={notice} className="text-help text-destructive">
            {notice}
          </p>
        ))}
        <p className="text-help text-muted-foreground">
          {t("visit.photosHint")}
        </p>
      </section>

      {signsOwnWork && status === "completed" && (
        <TechnicianSignatureStep pad={technicianPad} onInk={setTechnicianInk} />
      )}

      <SignatureStep
        status={status}
        answer={signature}
        onChange={setSignature}
        pad={pad}
        errors={state.fields}
      />

      {/* Pinned to the bottom of the screen at every width: under the thumb on
          a phone, and on a desk it keeps the button — and the reason it is not
          live yet — in view through a form three screens tall. A disabled
          button that does not say why is a form that looks broken. */}
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 border-t border-border bg-card p-3 md:bottom-4 md:mx-0 md:flex-row md:items-center md:justify-end md:gap-4 md:rounded-lg md:border md:shadow-md">
        {blocker?.reason === "period" && (
          <p className="flex items-center gap-2 text-help text-muted-foreground md:mr-auto">
            <TriangleAlert
              className="size-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            {t("visit.periodMissing")}
          </p>
        )}
        {blocker?.reason === "missing" && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-help text-muted-foreground md:mr-auto">
            <TriangleAlert
              className="size-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <span>
              {t("visit.checklistIncomplete", { count: blocker.missing })}
            </span>
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={goToFirstUnanswered}
            >
              {t("visit.goToFirstUnanswered")}
            </Button>
          </p>
        )}
        {blocker?.reason === "note" && (
          <p className="flex items-center gap-2 text-help text-muted-foreground md:mr-auto">
            <TriangleAlert
              className="size-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            {t("visit.noteRequiredMissing", { count: blocker.missing })}
          </p>
        )}
        {!blocker && technicianSignatureMissing && (
          <p className="flex items-center gap-2 text-help text-muted-foreground md:mr-auto">
            <TriangleAlert
              className="size-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            {t("visit.technicianSignature.missing")}
          </p>
        )}
        {!blocker && !technicianSignatureMissing && signatureMissing && (
          <p className="flex items-center gap-2 text-help text-muted-foreground md:mr-auto">
            <TriangleAlert
              className="size-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            {t(`visit.signature.missing.${signatureMissing}`)}
          </p>
        )}
        <Button
          type="submit"
          size="xl"
          className="w-full md:w-auto"
          disabled={
            Boolean(blocker) ||
            Boolean(signatureMissing) ||
            Boolean(technicianSignatureMissing) ||
            timesInvalid ||
            template.isPending ||
            state.pending
          }
        >
          {state.pending ? (
            <Loader2 className="animate-spin" />
          ) : (
            <CheckCircle2 />
          )}
          {state.pending ? t("common.saving") : t("visit.save")}
        </Button>
      </div>
    </form>
  );
}

/**
 * The visit is on this device and will go when the connection does.
 *
 * Calm on purpose, and with no spinner: nothing here is waiting on the
 * network, and a spinner would tell the technician to stand in the machine
 * room until it stops. The work is safe; the next thing they need is the next
 * lift.
 */
function QueuedState({ elevatorId }: { elevatorId: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3 rounded-lg border border-border-subtle bg-card p-4">
        <CloudOff
          className="mt-0.5 size-5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="flex flex-col gap-1">
          <p role="status" className="text-body font-medium">
            {t("visit.queued")}
          </p>
          <p className="text-help text-muted-foreground">
            {t("visit.queuedHint")}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Link to="/scan" className={buttonVariants({ size: "xl" })}>
          <QrCode />
          {t("detail.scanAnother")}
        </Link>
        <Link
          to="/elevators/$id"
          params={{ id: elevatorId }}
          className={buttonVariants({ variant: "secondary", size: "lg" })}
        >
          {t("visit.backToElevator")}
        </Link>
        <Link
          to="/outbox"
          className={buttonVariants({ variant: "ghost", size: "lg" })}
        >
          {t("visit.openOutbox")}
        </Link>
      </div>
    </div>
  );
}
