/**
 * Who may do what with the ledger, mirroring the API's permission resources,
 * and the small rules the screens share. The server enforces all of it; this
 * only decides what is offered.
 */
import type { Role } from "@/components/layout/nav-config";
import { addMonths, todayIso } from "@/lib/date";

/** `ledger`: accounts, cash balances, statements and the summary. */
export function canReadLedger(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "accountant";
}

/** `ledger_document`: collections and payments out. Operations takes money at the door. */
export function canRecordMoney(role: Role | null): boolean {
  return canReadLedger(role) || role === "operations";
}

/** `field_collection`: money taken in the field, technicians included (F1). */
export function canCollectInField(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations" || role === "technician";
}

/** `ledger_handover`: the office takes a technician's cash back into a till. */
export function canTakeHandover(role: Role | null): boolean {
  return canReadLedger(role);
}

/** `ledger_admin`: manual entries, transfers, opening balances, the closed-through date. */
export function canAdminLedger(role: Role | null): boolean {
  return role === "owner" || role === "accountant";
}

/**
 * How a balance reads. Positive: the party owes the firm (receivable).
 * Negative: the firm owes them (payable). Zero: settled.
 */
export function balanceSide(balance: string | number): "receivable" | "payable" | "settled" {
  const value = Number(balance);
  if (value > 0) return "receivable";
  if (value < 0) return "payable";
  return "settled";
}

/** The absolute value, as the API's decimal string, for showing beside its side. */
export function absAmount(balance: string): string {
  return balance.startsWith("-") ? balance.slice(1) : balance;
}

/** A statement's default range: the first of the month three months back, to today. */
export function defaultStatementRange(): { start: string; end: string } {
  const today = todayIso();
  return { start: addMonths(`${today.slice(0, 7)}-01`, -2), end: today };
}

/**
 * What a collection pays, spread over the account's open invoices oldest
 * first, never more than each one's remainder. Whatever is left stays
 * unallocated on the account (an advance), which the API allows.
 */
export function allocate(
  amount: number,
  invoices: { id: string; remaining: string }[],
): { invoice: string; amount: string }[] {
  let left = Math.round(amount * 100);
  const applies: { invoice: string; amount: string }[] = [];
  for (const invoice of invoices) {
    if (left <= 0) break;
    const room = Math.round(Number(invoice.remaining) * 100);
    if (room <= 0) continue;
    const take = Math.min(left, room);
    applies.push({ invoice: invoice.id, amount: (take / 100).toFixed(2) });
    left -= take;
  }
  return applies;
}

/** `projects` (F11): the office runs them; the accountant reads them. */
export function canReadProjects(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations" || role === "accountant";
}

export function canWriteProjects(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations";
}
