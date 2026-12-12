/**
 * The form editor's own rules: the order it sends after a move.
 *
 * The server refuses a reorder that is not the period's whole live list, each
 * row once. A wrong list here is a refusal on every tap of an arrow.
 */
import { describe, expect, it } from "vitest";
import { canEditChecklistTemplate, parseMonths, reorderIds } from "@/lib/checklist-template";

const ROWS = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

describe("moving a row", () => {
  it("moves one row up or down and keeps every other in place", () => {
    expect(reorderIds(ROWS, 2, 1)).toEqual(["a", "c", "b", "d"]);
    expect(reorderIds(ROWS, 0, 1)).toEqual(["b", "a", "c", "d"]);
    expect(reorderIds(ROWS, 0, 3)).toEqual(["b", "c", "d", "a"]);
  });

  it("always sends the whole list, each row once", () => {
    const next = reorderIds(ROWS, 3, 0) ?? [];
    expect([...next].sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("sends nothing for a move that goes nowhere or off the list", () => {
    expect(reorderIds(ROWS, 1, 1)).toBeNull();
    expect(reorderIds(ROWS, 0, -1)).toBeNull();
    expect(reorderIds(ROWS, 3, 4)).toBeNull();
    expect(reorderIds([], 0, 1)).toBeNull();
  });

  it("works on the rows it is given: an archived row the editor does not list is not sent", () => {
    const live = ROWS.filter((row) => row.id !== "b");
    expect(reorderIds(live, 2, 0)).toEqual(["d", "a", "c"]);
  });
});

describe("who edits the form", () => {
  it("is the owner and the admin, and nobody else", () => {
    expect(canEditChecklistTemplate("owner")).toBe(true);
    expect(canEditChecklistTemplate("admin")).toBe(true);
    expect(canEditChecklistTemplate("operations")).toBe(false);
    expect(canEditChecklistTemplate("technician")).toBe(false);
    expect(canEditChecklistTemplate(null)).toBe(false);
  });
});

describe("a period's length", () => {
  it("is whole months from one to sixty", () => {
    expect(parseMonths("3")).toBe(3);
    expect(parseMonths(" 12 ")).toBe(12);
    expect(parseMonths("0")).toBeNull();
    expect(parseMonths("61")).toBeNull();
    expect(parseMonths("1.5")).toBeNull();
    expect(parseMonths("")).toBeNull();
  });
});
