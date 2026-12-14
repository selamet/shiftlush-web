/**
 * F12: who may do what with the assistant; mirrors the API's `assistant` and
 * `assistant_settings` resources. The server enforces it; this decides what
 * is offered.
 */
import type { Role } from "@/components/layout/nav-config";
import type { AssistantSource } from "@/api/assistant-queries";

/** Everyone may ask; what it reads for them is their own role's reads. */
export function canAskAssistant(role: Role | null): boolean {
  return role !== null;
}

/** Turning it on for the firm is the owner's or the admin's call. */
export function canSwitchAssistant(role: Role | null): boolean {
  return role === "owner" || role === "admin";
}

/** Where a cited record opens in the app. */
export function sourceHref(source: AssistantSource): string {
  switch (source.type) {
    case "fault":
      return `/faults/${source.id}`;
    case "customer":
      return `/customers/${source.id}`;
    default:
      return "/plan";
  }
}

/** The answer split into text and citation markers like [S1], in order. */
export function splitCitations(answer: string): Array<{ text: string } | { key: string }> {
  const parts: Array<{ text: string } | { key: string }> = [];
  let last = 0;
  for (const match of answer.matchAll(/\[(S\d+)\]/g)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ text: answer.slice(last, at) });
    parts.push({ key: match[1] });
    last = at + match[0].length;
  }
  if (last < answer.length) parts.push({ text: answer.slice(last) });
  return parts;
}
