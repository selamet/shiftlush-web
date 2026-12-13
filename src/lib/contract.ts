/**
 * The things a contract screen shows that the record does not store.
 *
 * Split from the money on purpose. Totals are computed on the server, because
 * adding decimals up in JavaScript is how a contract worth 4,750.00 becomes
 * 4,749.999999999999. These are dates, and two of them depend on *now* — which
 * is the reader's clock, not the server's. A "days remaining" computed in
 * Istanbul and rendered in Berlin should say what the reader's calendar says.
 */
import type { Contract } from "@/api/queries";
import type { Role } from "@/components/layout/nav-config";
import { addDays, isIsoDate, toIso } from "@/lib/date";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Whole days between two calendar days, counted in UTC.
 *
 * Not because these are UTC dates — they are not, they are days on a wall
 * calendar. UTC is simply the one axis on which every day is exactly twenty-four
 * hours long, so the subtraction cannot pick up the spare hour a daylight-saving
 * change puts in the middle of a span.
 */
function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / MS_PER_DAY;
}

/** Whole days from today until the date, negative once it has passed. */
export function daysUntil(date: string | null | undefined, today = new Date()): number | null {
  if (!isIsoDate(date)) return null;
  // The reader's calendar day, not the server's: "expires in 3 days" should
  // agree with the calendar on the wall next to whoever is reading it.
  return daysBetween(toIso(today), date);
}

/**
 * When somebody should be told the contract is ending.
 *
 * The notice period counted back from the end date. Null when no period is set,
 * rather than defaulting to a number — a contract nobody has given a notice
 * period has no reminder date, and inventing one would put a date on a screen
 * that exists nowhere else.
 */
export function reminderDate(contract: Pick<Contract, "end_date" | "renewal_notice_days">) {
  if (!isIsoDate(contract.end_date) || !contract.renewal_notice_days) return null;
  return addDays(contract.end_date, -contract.renewal_notice_days);
}

/**
 * The term a renewal would run for: the day after this one ends, for as long as
 * this one ran.
 *
 * A proposal the renewal dialogue starts from, not a decision — the server
 * takes both dates and the user can change either.
 */
export function proposedRenewal(contract: Pick<Contract, "start_date" | "end_date">) {
  if (!isIsoDate(contract.start_date) || !isIsoDate(contract.end_date)) return null;
  // The day *after* the old term ends. A renewal starting on the closing day
  // would bill both terms for it.
  const start = addDays(contract.end_date, 1);
  const lengthInDays = daysBetween(contract.start_date, contract.end_date);
  return { start, end: addDays(start, lengthInDays) };
}

/**
 * Whether the contract's VAT-derived amounts exist at all.
 *
 * `vat_amount` and `monthly_total` come back null exactly when no rate was ever
 * stated, and `formatMoney` renders null as an empty string. So without asking
 * this question first, the two most consequential numbers on a contract screen
 * are simply missing — and a missing number reads as a screen that did not
 * finish loading, not as a contract nobody has finished writing.
 *
 * `zero_rated` is deliberately not this. A contract at 0% has a VAT amount of
 * zero and a total equal to its subtotal: both known, both printable, both
 * settled. Folding the two states together here would throw away the very
 * distinction the server added `vat_status` to make.
 *
 * No arithmetic happens here or anywhere else in the client — this reads the
 * server's own verdict and nothing more.
 */
export function vatUnstated(contract: Pick<Contract, "vat_status">): boolean {
  return contract.vat_status === "unset";
}

/** How many distinct buildings the contract covers, from its lines. */
export function buildingNames(contract: Pick<Contract, "lines">): string[] {
  const names = new Set<string>();
  for (const line of contract.lines ?? []) {
    if (line.removed_at === null && line.building_name) names.add(line.building_name);
  }
  return [...names];
}

/** The lines still being billed. A closed line stays on the record as history. */
export function openLines(contract: Pick<Contract, "lines">) {
  return (contract.lines ?? []).filter((line) => line.removed_at === null);
}

/**
 * The other half: lines that have been closed.
 *
 * The counterpart to `openLines` and the reason that function is a filter
 * rather than a deletion. These are periods the contract really covered and
 * really billed for, and a screen that only ever renders the open lines tells
 * the user their history was thrown away when an elevator came off.
 *
 * Newest first: what was closed most recently is what someone is looking for.
 */
export function closedLines(contract: Pick<Contract, "lines">) {
  return (contract.lines ?? [])
    .filter((line) => line.removed_at !== null)
    .sort((a, b) => (b.removed_at ?? "").localeCompare(a.removed_at ?? ""));
}

/** Who may write contracts — the server's matrix, mirrored to hide what it would refuse. */
export function canWriteContracts(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations";
}

/**
 * Whether the contract can be activated by this role.
 *
 * Only a draft can be, and only by the roles that may write contracts; the
 * server enforces both (`CONTRACT_NOT_DRAFT`, permission), this hides the button.
 */
export function canActivate(status: string | null | undefined, role: Role | null): boolean {
  return status === "draft" && canWriteContracts(role);
}

/**
 * What can be done to a contract in the state it is in.
 *
 * The server accepts more than this — it will renew a draft and edit a
 * terminated contract — but a button is an invitation, and none of those is
 * something anyone means to do. A closed contract (terminated, renewed) is a
 * record; nothing on it is offered.
 */
export function contractActions(status: string | null | undefined, role: Role | null) {
  const writes = canWriteContracts(role);
  return {
    activate: canActivate(status, role),
    edit: writes && (status === "draft" || status === "active"),
    // An expired contract is renewed to pick its lifts back up.
    renew: writes && (status === "active" || status === "expired"),
    // A draft too: it is the only way to let go of the lifts an abandoned
    // draft is holding.
    terminate: writes && (status === "draft" || status === "active"),
    // Putting a lift on, or taking one off, a contract that is over would
    // rewrite a record of what was covered.
    elevators: writes && (status === "draft" || status === "active"),
  };
}

/**
 * How the end of the term reads, as a key and its count.
 *
 * "-5 days to the end" is arithmetic, not a sentence. A contract that was
 * closed early says nothing here: its end date is no longer when it ends.
 */
export function endCountdown(
  status: string | null | undefined,
  daysToEnd: number | null,
): { key: "daysToEnd" | "endsToday" | "endedDaysAgo"; count: number } | null {
  if (daysToEnd === null || status === "terminated" || status === "renewed") return null;
  if (daysToEnd > 0) return { key: "daysToEnd", count: daysToEnd };
  if (daysToEnd === 0) return { key: "endsToday", count: 0 };
  return { key: "endedDaysAgo", count: -daysToEnd };
}

/** A renewal's dates as typed: both real dates, the end after the start. */
/**
 * Whether a renewal can activate its successor in the same step.
 *
 * The server activates under the checks of POST /activate: the successor needs
 * at least one lift and a VAT rate. Not carrying the lifts leaves it empty and
 * not copying the terms leaves it without a rate, so either choice means the
 * new contract can only start as a draft.
 */
export function renewalCanActivate(carryElevators: boolean, copyTerms: boolean, lineCount: number): boolean {
  return carryElevators && copyTerms && lineCount > 0;
}

/**
 * A renewal's price rise as the server takes it: "40,5" typed the Turkish way
 * becomes "40.5". Blank is not a percent; callers treat it as "no rise".
 */
export function normalisePercent(text: string): string {
  return text.trim().replace(",", ".");
}

/** Blank, or a percent from 0 to 1000 with at most two decimals. */
export function increaseValid(text: string): boolean {
  const value = normalisePercent(text);
  if (value === "") return true;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(value)) return false;
  return Number(value) <= 1000;
}

export function renewalDatesValid(start: string, end: string): boolean {
  return isIsoDate(start) && isIsoDate(end) && end > start;
}
