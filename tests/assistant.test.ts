import { describe, expect, it } from "vitest";
import { canSwitchAssistant, sourceHref, splitCitations } from "@/lib/assistant";

describe("splitCitations", () => {
  it("splits text and citation markers in order", () => {
    expect(splitCitations("Iki ariza var [S1] ve [S2].")).toEqual([
      { text: "Iki ariza var " },
      { key: "S1" },
      { text: " ve " },
      { key: "S2" },
      { text: "." },
    ]);
  });

  it("leaves plain text alone", () => {
    expect(splitCitations("Yok.")).toEqual([{ text: "Yok." }]);
  });
});

describe("sourceHref", () => {
  it("opens each kind of record where it lives", () => {
    expect(sourceHref({ key: "S1", type: "fault", id: "f", label: "F" })).toBe("/faults/f");
    expect(sourceHref({ key: "S2", type: "customer", id: "c", label: "C" })).toBe("/customers/c");
    expect(sourceHref({ key: "S3", type: "planned_visit", id: "p", label: "P" })).toBe("/plan");
  });
});

describe("canSwitchAssistant", () => {
  it("is the owner's and the admin's", () => {
    expect(canSwitchAssistant("owner")).toBe(true);
    expect(canSwitchAssistant("admin")).toBe(true);
    expect(canSwitchAssistant("operations")).toBe(false);
  });
});
