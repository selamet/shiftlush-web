/**
 * The rules a maintenance visit form applies before it asks the server.
 *
 * Kept apart from the screen for the same reason `lib/contract.ts` is: these
 * are decisions with consequences — a visit recorded as complete is a signed
 * statement that sixteen things were looked at — and a decision buried in a
 * component can only be checked by rendering it. Here each one is a function
 * of plain values and the unit suite reads it directly.
 *
 * None of this is a second validator. The server still decides whether the
 * contract backs the elevator, whether the technician may be named and whether
 * the checklist is well formed. What lives here is what the *form* owes the
 * person filling it in: which answers are still missing, and what exactly gets
 * sent once they are given.
 */
import type { components } from "@/api/generated";
import {
  allOf,
  type MaintenanceChecklistResult,
  type MaintenanceVisitStatus,
} from "@/api/enums";
import type { Role } from "@/components/layout/nav-config";

type VisitWrite = components["schemas"]["MaintenanceVisitWriteRequest"];

/** Left to right as the segmented control draws them: the expected answer first. */
export const CHECKLIST_RESULTS = allOf<MaintenanceChecklistResult>()([
  "ok",
  "attention_needed",
  "not_applicable",
]);

/** `completed` first because it is the default and by far the commonest outcome. */
export const VISIT_STATUSES = allOf<MaintenanceVisitStatus>()([
  "completed",
  "incomplete",
  "access_denied",
]);

/** How many photos one visit form will carry. More than this is a gallery, not evidence. */
export const MAX_VISIT_PHOTOS = 4;

export interface ChecklistAnswer {
  result: MaintenanceChecklistResult;
  /** Only shown, and only sent, under a row marked `attention_needed`. */
  note: string;
}

export type ChecklistTemplate = components["schemas"]["ChecklistTemplate"];

/** One heading's rows as the form draws them: an area (F5) or a period, and its items in order. */
export interface FormSection {
  key: string;
  name: string;
  items: { id: string; label: string; requiresNote: boolean }[];
}

/**
 * The rows a visit of the chosen period has to answer.
 *
 * Cumulative, as on the paper: a six-monthly visit is the monthly one plus the
 * six-monthly rows, a twelve-monthly visit is all three. So the list is every
 * period no longer than the chosen one, shortest first, each with its own rows
 * in the firm's order. A period with no rows is left out — a heading over
 * nothing is a section nobody can complete.
 */
export function formSections(
  template: Pick<ChecklistTemplate, "periods">,
  periodId: string | null | undefined,
  driveType = "",
): FormSection[] {
  const chosen = template.periods.find((period) => period.id === periodId);
  if (!chosen) return [];
  // F5: grouped by area where the firm gave one, in the order the areas first
  // appear; a row with no area stays under its period. Rows for other drive
  // types are not this lift's — the server does not ask for them either.
  const sections = new Map<string, FormSection>();
  for (const period of [...template.periods]
    .filter((one) => one.months <= chosen.months)
    .sort((one, other) => one.months - other.months)) {
    for (const item of [...period.items].sort(
      (one, other) => one.order - other.order,
    )) {
      const types: readonly string[] = item.drive_types ?? [];
      if (driveType && types.length > 0 && !types.includes(driveType)) continue;
      const area = item.category ?? "";
      const key = area ? `area:${area}` : `period:${period.id}`;
      const section = sections.get(key) ?? {
        key,
        name: area || period.name,
        items: [],
      };
      section.items.push({
        id: item.id,
        label: item.label,
        requiresNote: Boolean(item.requires_note),
      });
      sections.set(key, section);
    }
  }
  return [...sections.values()];
}

/** F5: the rows answered "attention needed" that the form asks a note for and that have none. */
export function missingNotes(
  sections: readonly FormSection[],
  checklist: Checklist,
): string[] {
  return sections.flatMap((section) =>
    section.items
      .filter((item) => item.requiresNote)
      .filter((item) => {
        const answer = checklist[item.id];
        return answer?.result === "attention_needed" && !answer.note.trim();
      })
      .map((item) => item.id),
  );
}

/** Every row id the sections list, in form order. */
export function sectionItemIds(sections: readonly FormSection[]): string[] {
  return sections.flatMap((section) => section.items.map((item) => item.id));
}

/**
 * The answers given so far, by template item id. An absent id is unanswered.
 *
 * Absent rather than defaulted, and that is the point of the whole form: a row
 * that starts on "Evet" is a signature nobody gave. A visit is evidence that a
 * named person checked the brakes; a checklist the technician could submit by
 * scrolling past it is evidence of nothing.
 *
 * It may hold answers to rows the current period no longer lists — somebody
 * answered the twelve-monthly rows and then switched to the monthly form.
 * Those are kept, so switching back loses nothing, and never counted or sent:
 * every function here works over the ids of the sections on screen.
 */
export type Checklist = Partial<Record<string, ChecklistAnswer>>;

export function answeredCount(
  ids: readonly string[],
  checklist: Checklist,
): number {
  return ids.filter((id) => checklist[id] !== undefined).length;
}

/**
 * Answers every listed row still unanswered as "ok", and says which those were.
 *
 * Most visits find nothing wrong, and sixty-six taps to say so is sixty-six
 * chances to stop reading the list. The order this supports is the honest one:
 * mark the rows that are not right first, then say the rest were. So it never
 * touches a row that already has an answer — least of all one somebody wrote a
 * note under.
 */
export function fillUnanswered(
  ids: readonly string[],
  checklist: Checklist,
): { next: Checklist; filled: string[] } {
  const filled = ids.filter((id) => checklist[id] === undefined);
  const next: Checklist = { ...checklist };
  for (const id of filled) next[id] = { result: "ok", note: "" };
  return { next, filled };
}

/**
 * Takes `fillUnanswered` back, for the rows it filled and nothing else.
 *
 * A row the person has since changed — to "no", or by writing under it — is
 * theirs now, and undo leaves it alone.
 */
export function unfill(
  checklist: Checklist,
  filled: readonly string[],
): Checklist {
  const next: Checklist = { ...checklist };
  for (const id of filled) {
    const current = next[id];
    if (current?.result === "ok" && !current.note) delete next[id];
  }
  return next;
}

/** The first listed row still waiting for an answer, so the form can take the reader to it. */
export function firstUnanswered(
  ids: readonly string[],
  checklist: Checklist,
): string | null {
  return ids.find((id) => checklist[id] === undefined) ?? null;
}

/**
 * Why the form cannot be sent yet, or `null` when it can.
 *
 * A visit recorded as complete names its period and answers every row that
 * period lists. A visit that was cut short or never got through the door has,
 * by definition, rows nobody could check — demanding an answer for those would
 * push the technician into inventing one, which is the exact failure the empty
 * default exists to stop. Those statuses need a reason instead, and the
 * browser's `required` on that field already holds the line without a rule
 * here.
 */
export function submitBlocker(
  status: MaintenanceVisitStatus,
  periodId: string | null | undefined,
  ids: readonly string[],
  checklist: Checklist,
  notes: readonly string[] = [],
):
  | { reason: "period" }
  | { reason: "missing"; missing: number }
  | { reason: "note"; missing: number }
  | null {
  // A note asked for is asked for whatever the visit's status: the server checks it on every answer.
  if (notes.length > 0) return { reason: "note", missing: notes.length };
  if (status !== "completed") return null;
  if (!periodId) return { reason: "period" };
  const missing = ids.length - answeredCount(ids, checklist);
  return missing > 0 ? { reason: "missing", missing } : null;
}

/**
 * Why a lift cannot have a visit recorded against it right now, or null.
 *
 * "none": no contract covers it. "draft": the covering contract has not been
 * activated. "ended": it is expired, terminated or renewed. The server refuses
 * a visit against anything but an active contract; said before the form opens
 * rather than after every row is answered.
 */
export function visitBlocker(elevator: {
  current_contract?: { status?: string | null } | null;
}): "none" | "draft" | "ended" | null {
  const contract = elevator.current_contract;
  if (!contract) return "none";
  if (contract.status === "draft") return "draft";
  // A response that does not say is not a refusal: the server still decides.
  if (!contract.status || contract.status === "active") return null;
  return "ended";
}

/** Who may record a visit at all — the server's matrix, mirrored to hide what it would refuse. */
export function canRecordVisits(role: Role | null): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "operations" ||
    role === "technician"
  );
}

/**
 * Reading is the same four roles as writing today. A separate function anyway,
 * because they are separate rows of the server's matrix and the day one moves
 * the call sites should not all have to be found again.
 */
export function canReadVisits(role: Role | null): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "operations" ||
    role === "technician"
  );
}

/**
 * Owner and admin, the roles the server lets correct a recorded visit
 * (`maintenance_visit_edit`): change its day or its notes, or delete it.
 */
export function canCorrectVisits(role: Role | null): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Whether the person filling in the form may choose the visit's day.
 *
 * The office types in paper forms after the fact, so every role that names the
 * technician picks the day, up to today. A technician records the visit they
 * are standing at, which happens today: the day is fixed, as it always was.
 */
export function picksVisitDate(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations";
}

/** The visit fields a refusal may name, as the form labels them. */
const REFUSED_FIELD_LABELS: Record<string, string> = {
  visit_date: "visit.fields.visitDate",
  elevator: "visit.fields.elevator",
  contract: "visit.fields.contract",
  technician: "visit.fields.technician",
  status: "visit.fields.status",
  status_note: "visit.fields.statusNote",
  work_notes: "visit.fields.workNotes",
  parts_replaced: "visit.fields.partsReplaced",
  items: "visit.fields.checked",
  checklist_period: "visit.fields.period",
};

/**
 * The message keys of the fields a refusal named, once each, in the order
 * named. `items.3.result` is the checklist; a field this map does not know is
 * left out rather than shown as the server spells it.
 */
export function refusedFieldKeys(fields: readonly string[]): string[] {
  const keys = fields
    .map((field) => REFUSED_FIELD_LABELS[field.split(".")[0]])
    .filter((key): key is string => Boolean(key));
  return [...new Set(keys)];
}

/**
 * The answers a fault opened from a visit is about, one per line: the label,
 * and the technician's note beside it when there is one.
 */
export function flaggedLines(
  items: readonly { result: string; label?: string; note?: string }[],
): string[] {
  return items
    .filter((item) => item.result === "attention_needed")
    .map((item) => {
      const label = (item.label ?? "").trim();
      const note = (item.note ?? "").trim();
      return note ? `${label} — ${note}` : label;
    })
    .filter(Boolean);
}

/** The query that asks whether a lift already has a visit on a given day. */
export function sameDayVisitParams(elevatorId: string, day: string) {
  return {
    elevator: elevatorId,
    visit_date_after: day,
    visit_date_before: day,
    page_size: 5,
  };
}

export interface VisitFormState {
  elevatorId: string;
  contractId: string;
  role: Role | null;
  /** Ignored for a technician; see `buildVisitBody`. */
  technicianId?: string;
  visitDate: string;
  status: MaintenanceVisitStatus;
  statusNote?: string;
  workNotes?: string;
  partsReplaced?: string;
  riskNotes?: string;
  /** The period chosen, and the rows it lists; see `formSections`. */
  periodId?: string | null;
  sections: readonly FormSection[];
  /** The template's own `loaded_at`, echoed. Never this device's clock. */
  templateLoadedAt?: string;
  /** Time of day, `HH:MM`. */
  startedAt?: string;
  finishedAt?: string;
  driveType?: string;
  serialNumber?: string;
  /** True once the technician has put their own signature on the pad. */
  technicianSigned?: boolean;
  checklist: Checklist;
}

/** "" and whitespace are "left blank", which is said by leaving the key out. */
function filled(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? undefined : trimmed;
}

/**
 * The request body, written out field by field.
 *
 * Not `formValues()` like the other forms, because most of this form is not in
 * the form: the checklist and the status are state that drives what is shown,
 * and the elevator, contract and date are facts the screen already holds. What
 * the person typed is a minority of what is sent.
 *
 * Three omissions, each deliberate:
 *
 * - `technician` for a technician. The server records the visit as theirs and
 *   refuses one naming anybody else, so sending their own id would be a
 *   chance to send the wrong one and nothing else.
 * - `status_note` on a completed visit. The field is hidden once the status is
 *   back on "completed", and a reason typed for "access denied" and then
 *   abandoned is not a note about a visit that went fine.
 * - A note on any row not marked `attention_needed`, for the same reason: the
 *   box is only on screen under that answer, and what is sent is what was
 *   visible when the button was pressed.
 *
 * Rows go in form order rather than the order they were tapped, so two
 * submissions of the same answers are the same body — which is what the
 * idempotency key compares when a retry arrives.
 */
export function buildVisitBody(state: VisitFormState): VisitWrite {
  const body: VisitWrite = {
    elevator: state.elevatorId,
    contract: state.contractId,
    visit_date: state.visitDate,
    status: state.status,
  };

  const technician = filled(state.technicianId);
  if (state.role !== "technician" && technician) body.technician = technician;

  const statusNote = filled(state.statusNote);
  if (state.status !== "completed" && statusNote) body.status_note = statusNote;

  const workNotes = filled(state.workNotes);
  if (workNotes) body.work_notes = workNotes;
  const partsReplaced = filled(state.partsReplaced);
  if (partsReplaced) body.parts_replaced = partsReplaced;

  const riskNotes = filled(state.riskNotes);
  if (riskNotes) body.risk_notes = riskNotes;
  const startedAt = filled(state.startedAt);
  if (startedAt) body.started_at = startedAt;
  const finishedAt = filled(state.finishedAt);
  if (finishedAt) body.finished_at = finishedAt;
  const driveType = filled(state.driveType);
  if (driveType)
    body.drive_type = driveType as NonNullable<VisitWrite["drive_type"]>;
  const serialNumber = filled(state.serialNumber);
  if (serialNumber) body.serial_number = serialNumber;
  if (state.technicianSigned) body.technician_signature_status = "signed";

  if (state.periodId) {
    body.checklist_period = state.periodId;
    // What the server checks completeness against: the form as it was when
    // this phone loaded it. An item the office adds while the visit waits in
    // the outbox is not one this visit could have answered.
    if (state.templateLoadedAt)
      body.template_loaded_at = state.templateLoadedAt;
  }

  // Only the rows on screen. An answer given under the twelve-monthly form before the
  // period was switched back to the monthly one belongs to a form that was not the
  // one submitted.
  const items: NonNullable<VisitWrite["items"]> = [];
  for (const id of sectionItemIds(state.sections)) {
    const answer = state.checklist[id];
    if (!answer) continue;
    items.push({
      template_item: id,
      result: answer.result,
      note:
        answer.result === "attention_needed" ? (filled(answer.note) ?? "") : "",
    });
  }
  // Left out when nothing was answered. On a create the two mean the same
  // thing, and an empty list is the one body that reads as "clear the
  // checklist" if this ever becomes an edit.
  if (items.length > 0) body.items = items;

  return body;
}

/** How many of an elevator's visits its own page shows before "all of them". */
export const ELEVATOR_HISTORY_SIZE = 5;

/**
 * The request behind an elevator's history panel.
 *
 * Here rather than beside the panel because the route prefetches it, and the
 * router is in the entry chunk: importing it from the component module would
 * pull the panel, and everything it renders, in with it.
 */
export function elevatorHistoryParams(elevatorId: string) {
  return {
    elevator: elevatorId,
    ordering: "-visit_date",
    page_size: ELEVATOR_HISTORY_SIZE,
  };
}

/** The rows a reader should look at first. */
export function attentionCount(items: readonly { result: string }[]): number {
  return items.filter((item) => item.result === "attention_needed").length;
}

/** A recorded answer as every reader gets it: by label, under its section. */
export interface ReadAnswer {
  id: string;
  label?: string;
  section?: string;
  order?: number;
  result: string;
  note?: string;
}

/**
 * A visit's answers as its form laid them out: sections in the order they
 * first appear, rows by their copied `order`.
 *
 * Works the same for a visit recorded on the firm's form and for one recorded
 * on the sixteen fixed rows before it: the server gave those old rows a label,
 * one generic section and their old position, so no reader needs the enum.
 */
export function groupAnswers<Answer extends ReadAnswer>(
  items: readonly Answer[],
): { section: string; items: Answer[] }[] {
  const ordered = [...items].sort(
    (one, other) => (one.order ?? 0) - (other.order ?? 0),
  );
  const groups: { section: string; items: Answer[] }[] = [];
  for (const item of ordered) {
    const section = item.section ?? "";
    let group = groups.find((one) => one.section === section);
    if (!group) {
      group = { section, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** "09:10:00" or "09:10" → "09:10"; anything else → "". */
export function timeOfDay(value: string | null | undefined): string {
  const match = /^(\d{2}):(\d{2})/.exec(value ?? "");
  return match ? `${match[1]}:${match[2]}` : "";
}

/** The wall-clock time on this device, as the form's time inputs want it. */
export function nowTimeOfDay(now: Date = new Date()): string {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}
