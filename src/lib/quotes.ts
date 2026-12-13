/**
 * Repair quotes: who may see and act on them, and which actions a quote's
 * state allows. The server holds the same rules; this only decides what is
 * offered, so nobody is shown a button the server would refuse.
 */
import type { Role } from "@/components/layout/nav-config";

/** The office prepares and answers for quotes; the accountant reads them. */
export function canReadQuotes(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations" || role === "accountant";
}

export function canWriteQuotes(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations";
}

export type QuoteAction = "edit" | "send" | "approve" | "reject" | "cancel";

/** What can be done with a quote in `status`, for someone who may write. */
export function quoteActions(status: string, canWrite: boolean): QuoteAction[] {
  if (!canWrite) return [];
  if (status === "draft") return ["edit", "send", "cancel"];
  if (status === "sent") return ["approve", "reject", "cancel"];
  return [];
}

/** Whether a quote has an amount to send: zero is refused by the server. */
export function quoteHasAmount(labour: string | null, parts: string | null): boolean {
  return Number(labour ?? "0") + Number(parts ?? "0") > 0;
}
