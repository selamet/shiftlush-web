/**
 * The office's home: which cards show, and that each opens the list the server
 * counted, with the same filters.
 */
import { describe, expect, it } from "vitest";
import type { Attention } from "@/api/queries";
import { attentionGroups } from "@/screens/OfficeHomeScreen";

const full: Attention = {
  today: "2026-12-13",
  plan: { period: "2026-12", overdue: 3, unassigned: 2 },
  faults: { active: 4, emergency: 1, unassigned: 2 },
  visits: { attention_without_fault: 5, since: "2026-11-13" },
  contracts: { ending: 1, drafts: 2 },
  inspections: { due: 6, overdue: 1 },
  billing: { drafts: 7, needs_price: 2 },
};

function card(groups: ReturnType<typeof attentionGroups>, key: string) {
  return groups.flatMap((group) => group.cards).find((one) => one.key === key);
}

describe("attentionGroups", () => {
  it("links each count to its list with the server's filters", () => {
    const groups = attentionGroups(full, "2026-12-13");

    expect(card(groups, "overdue")).toMatchObject({ count: 3, to: "/plan", search: { status: "planned", due_before: "2026-12-12" } });
    expect(card(groups, "emergency")).toMatchObject({ count: 1, to: "/faults", search: { priority: "emergency" }, urgent: true });
    expect(card(groups, "attention")).toMatchObject({
      count: 5,
      to: "/maintenance-visits",
      search: { attention: "true", has_fault: "false", visit_date_after: "2026-11-13" },
    });
    expect(card(groups, "ending")).toMatchObject({ to: "/contracts", search: { status: "active", ending_within: "30d" } });
    expect(card(groups, "needsPrice")).toMatchObject({ count: 2, to: "/billing", search: { status: "draft", needs_price: "true" } });
  });

  it("leaves out what the role may not read", () => {
    const accountant = attentionGroups(
      { ...full, plan: null, faults: null, visits: null, inspections: null },
      "2026-12-13",
    );

    expect(accountant.map((group) => group.titleKey)).toEqual(["home.groups.money"]);
  });
});
