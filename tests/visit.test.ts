/**
 * What the maintenance visit form sends, and when it lets it be sent.
 *
 * A visit recorded as complete is a statement that every row of the firm's
 * form was looked at by a named person on a named day. The two ways this goes wrong are both
 * silent: the form lets a complete visit through with rows nobody answered,
 * or it sends something the person never saw on screen — a note under a row
 * they changed their mind about, their own id where the server expects
 * nothing. Neither shows up in a render; both show up in a record somebody
 * relies on later.
 */
import { describe, expect, it } from "vitest";
import {
  answeredCount,
  attentionCount,
  buildVisitBody,
  fillUnanswered,
  firstUnanswered,
  formSections,
  missingNotes,
  groupAnswers,
  sectionItemIds,
  submitBlocker,
  timeOfDay,
  unfill,
  visitBlocker,
  type Checklist,
  type ChecklistTemplate,
  type VisitFormState,
} from "@/lib/visit";
import { technicianSignatureBlocker } from "@/lib/signature";
import { uploadRefusal } from "@/lib/upload";

function period(id: string, name: string, months: number, labels: string[]) {
  return {
    id,
    name,
    months,
    // Given out of order on purpose: the form sorts by `order`, not arrival.
    items: labels
      .map((label, index) => ({
        id: `${id}-${index + 1}`,
        label,
        order: index + 1,
        category: "",
        requires_note: false,
        drive_types: [] as (
          "geared_electric" | "gearless_electric" | "hydraulic"
        )[],
      }))
      .reverse(),
  };
}

/** A firm's form the way the paper has it: monthly, six-monthly, twelve-monthly. */
const TEMPLATE: ChecklistTemplate = {
  id: "t1",
  name: "Form",
  loaded_at: "2026-12-03T09:00:00Z",
  periods: [
    period("p12", "12 Aylik", 12, ["frame", "panel"]),
    period("p1", "Aylik", 1, ["fan", "light", "alarm"]),
    period("p6", "6 Aylik", 6, ["sheave", "governor"]),
  ],
};

const MONTHLY = formSections(TEMPLATE, "p1");
const MONTHLY_IDS = sectionItemIds(MONTHLY);

function allOk(ids: readonly string[]): Checklist {
  return Object.fromEntries(ids.map((id) => [id, { result: "ok", note: "" }]));
}

function state(overrides: Partial<VisitFormState> = {}): VisitFormState {
  return {
    elevatorId: "e1",
    contractId: "k1",
    role: "owner",
    technicianId: "u3",
    visitDate: "2026-10-20",
    status: "completed",
    periodId: "p1",
    sections: MONTHLY,
    templateLoadedAt: TEMPLATE.loaded_at,
    checklist: {},
    ...overrides,
  };
}

describe("the rows a period lists", () => {
  it("is cumulative: a period carries every shorter one, shortest first", () => {
    expect(formSections(TEMPLATE, "p1").map((section) => section.name)).toEqual(
      ["Aylik"],
    );
    expect(formSections(TEMPLATE, "p6").map((section) => section.name)).toEqual(
      ["Aylik", "6 Aylik"],
    );
    expect(
      formSections(TEMPLATE, "p12").map((section) => section.name),
    ).toEqual(["Aylik", "6 Aylik", "12 Aylik"]);
    expect(sectionItemIds(formSections(TEMPLATE, "p12"))).toHaveLength(7);
  });

  it("puts a three-monthly period the firm added between the two it sits between", () => {
    const withQuarter: ChecklistTemplate = {
      ...TEMPLATE,
      periods: [...TEMPLATE.periods, period("p3", "3 Aylik", 3, ["door"])],
    };
    expect(
      formSections(withQuarter, "p6").map((section) => section.name),
    ).toEqual(["Aylik", "3 Aylik", "6 Aylik"]);
    expect(
      formSections(withQuarter, "p1").map((section) => section.name),
    ).toEqual(["Aylik"]);
  });

  it("orders rows by the firm's order, and leaves out a period with none", () => {
    expect(MONTHLY[0]?.items.map((item) => item.label)).toEqual([
      "fan",
      "light",
      "alarm",
    ]);
    const withEmpty: ChecklistTemplate = {
      ...TEMPLATE,
      periods: [
        ...TEMPLATE.periods,
        { id: "p3", name: "3 Aylik", months: 3, items: [] },
      ],
    };
    expect(
      formSections(withEmpty, "p6").map((section) => section.name),
    ).toEqual(["Aylik", "6 Aylik"]);
  });

  it("groups by area and leaves out the rows for another drive type (F5)", () => {
    const base = period("p1", "Aylik", 1, ["fan", "rope", "oil"]);
    const [oil, rope, fan] = base.items;
    const areaTemplate: ChecklistTemplate = {
      ...TEMPLATE,
      periods: [
        {
          ...base,
          items: [
            { ...fan!, category: "Kabin" },
            { ...rope!, category: "Makine", drive_types: ["geared_electric"] },
            {
              ...oil!,
              category: "Makine",
              drive_types: ["hydraulic"],
              requires_note: true,
            },
          ],
        },
      ],
    };
    const all = formSections(areaTemplate, "p1");
    expect(all.map((section) => section.name)).toEqual(["Kabin", "Makine"]);
    expect(sectionItemIds(all)).toHaveLength(3);
    const hydraulic = formSections(areaTemplate, "p1", "hydraulic");
    expect(
      hydraulic.flatMap((section) => section.items.map((item) => item.label)),
    ).toEqual(["fan", "oil"]);

    const noted = {
      [oil!.id]: { result: "attention_needed" as const, note: " " },
    };
    expect(missingNotes(hydraulic, noted)).toEqual([oil!.id]);
    expect(
      missingNotes(hydraulic, {
        [oil!.id]: { result: "attention_needed", note: "leak" },
      }),
    ).toEqual([]);
    expect(
      submitBlocker("completed", "p1", sectionItemIds(hydraulic), noted, [
        oil!.id,
      ]),
    ).toEqual({
      reason: "note",
      missing: 1,
    });
  });

  it("lists nothing until a period is chosen", () => {
    expect(formSections(TEMPLATE, null)).toEqual([]);
    expect(formSections(TEMPLATE, "gone")).toEqual([]);
  });
});

describe("the checklist counter", () => {
  it("counts nothing on a fresh form, because nothing is preselected", () => {
    expect(answeredCount(MONTHLY_IDS, {})).toBe(0);
    expect(firstUnanswered(MONTHLY_IDS, {})).toBe("p1-1");
  });

  it("counts the answered rows whatever the answer", () => {
    const checklist: Checklist = {
      "p1-1": { result: "ok", note: "" },
      "p1-3": { result: "attention_needed", note: "worn" },
    };
    expect(answeredCount(MONTHLY_IDS, checklist)).toBe(2);
    expect(firstUnanswered(MONTHLY_IDS, checklist)).toBe("p1-2");
  });

  it("does not count an answer to a row the period no longer lists", () => {
    const checklist: Checklist = { "p12-1": { result: "ok", note: "" } };
    expect(answeredCount(MONTHLY_IDS, checklist)).toBe(0);
  });

  it("has no first unanswered row once every row is answered", () => {
    expect(firstUnanswered(MONTHLY_IDS, allOk(MONTHLY_IDS))).toBeNull();
  });
});

describe("whether the form can be sent", () => {
  it("holds a completed visit until every listed row is answered, and says how many remain", () => {
    const checklist = allOk(MONTHLY_IDS);
    delete checklist["p1-2"];
    expect(submitBlocker("completed", "p1", MONTHLY_IDS, checklist)).toEqual({
      reason: "missing",
      missing: 1,
    });
    expect(submitBlocker("completed", "p1", MONTHLY_IDS, {})).toEqual({
      reason: "missing",
      missing: 3,
    });
  });

  it("holds a completed visit that names no period", () => {
    expect(submitBlocker("completed", null, [], {})).toEqual({
      reason: "period",
    });
  });

  it("lets a completed visit through once every row is answered", () => {
    expect(
      submitBlocker("completed", "p1", MONTHLY_IDS, allOk(MONTHLY_IDS)),
    ).toBeNull();
  });

  it("never demands answers or a period for a visit that was cut short or never got in", () => {
    expect(submitBlocker("incomplete", null, [], {})).toBeNull();
    expect(submitBlocker("access_denied", "p1", MONTHLY_IDS, {})).toBeNull();
  });
});

describe("the request body", () => {
  it("sends the facts the screen holds and the answers in form order", () => {
    const body = buildVisitBody(
      state({
        checklist: {
          "p1-3": { result: "ok", note: "" },
          "p1-1": { result: "attention_needed", note: "  blades loose  " },
        },
      }),
    );
    expect(body).toEqual({
      elevator: "e1",
      contract: "k1",
      technician: "u3",
      visit_date: "2026-10-20",
      status: "completed",
      checklist_period: "p1",
      template_loaded_at: "2026-12-03T09:00:00Z",
      items: [
        {
          template_item: "p1-1",
          result: "attention_needed",
          note: "blades loose",
        },
        { template_item: "p1-3", result: "ok", note: "" },
      ],
    });
  });

  it("echoes the template's own loaded_at, so an office edit made since does not refuse the visit", () => {
    const body = buildVisitBody(
      state({ templateLoadedAt: "2026-12-01T08:00:00Z" }),
    );
    expect(body.template_loaded_at).toBe("2026-12-01T08:00:00Z");
  });

  it("drops answers to rows no longer listed after the period was switched back", () => {
    const answeredOnTwelve = allOk(
      sectionItemIds(formSections(TEMPLATE, "p12")),
    );
    const body = buildVisitBody(state({ checklist: answeredOnTwelve }));
    expect(body.items?.map((item) => item.template_item)).toEqual([
      "p1-1",
      "p1-2",
      "p1-3",
    ]);
  });

  it("carries the head of the paper form: times, the lift's plate, the risk lines", () => {
    const body = buildVisitBody(
      state({
        startedAt: "09:10",
        finishedAt: "09:55",
        driveType: "hydraulic",
        serialNumber: " 12345 ",
        riskNotes: " loose panel ",
        technicianSigned: true,
      }),
    );
    expect(body).toMatchObject({
      started_at: "09:10",
      finished_at: "09:55",
      drive_type: "hydraulic",
      serial_number: "12345",
      risk_notes: "loose panel",
      technician_signature_status: "signed",
    });
  });

  it("sends no period for a visit that names none", () => {
    const body = buildVisitBody(
      state({ status: "access_denied", periodId: null, sections: [] }),
    );
    expect(body).not.toHaveProperty("checklist_period");
    expect(body).not.toHaveProperty("template_loaded_at");
    expect(body).not.toHaveProperty("technician_signature_status");
  });

  it("leaves the technician out for a technician, whatever the field held", () => {
    const body = buildVisitBody(
      state({ role: "technician", technicianId: "someone-else" }),
    );
    expect(body).not.toHaveProperty("technician");
  });

  it("sends only the note that was visible: under a row answered no", () => {
    const body = buildVisitBody(
      state({
        checklist: {
          "p1-1": { result: "ok", note: "typed, then changed to OK" },
        },
      }),
    );
    expect(body.items).toEqual([
      { template_item: "p1-1", result: "ok", note: "" },
    ]);
  });

  it("drops a reason typed for another status once the visit is back to completed", () => {
    expect(buildVisitBody(state({ statusNote: "locked" }))).not.toHaveProperty(
      "status_note",
    );
    expect(
      buildVisitBody(
        state({ status: "access_denied", statusNote: " locked " }),
      ),
    ).toMatchObject({ status: "access_denied", status_note: "locked" });
  });

  it("leaves blank text out rather than sending empty strings", () => {
    const body = buildVisitBody(
      state({
        workNotes: "   ",
        partsReplaced: "",
        technicianId: "",
        riskNotes: " ",
        finishedAt: "",
      }),
    );
    expect(body).not.toHaveProperty("work_notes");
    expect(body).not.toHaveProperty("parts_replaced");
    expect(body).not.toHaveProperty("technician");
    expect(body).not.toHaveProperty("risk_notes");
    expect(body).not.toHaveProperty("finished_at");
  });

  it("omits the checklist entirely when no row was answered", () => {
    expect(buildVisitBody(state({ status: "incomplete" }))).not.toHaveProperty(
      "items",
    );
  });

  it("builds the same body for the same answers whatever order they were tapped in", () => {
    const one = buildVisitBody(
      state({
        checklist: {
          "p1-2": { result: "ok", note: "" },
          "p1-1": { result: "not_applicable", note: "" },
        },
      }),
    );
    const two = buildVisitBody(
      state({
        checklist: {
          "p1-1": { result: "not_applicable", note: "" },
          "p1-2": { result: "ok", note: "" },
        },
      }),
    );
    expect(JSON.stringify(one)).toBe(JSON.stringify(two));
  });
});

describe("the rows that need attention", () => {
  it("counts only attention_needed", () => {
    expect(
      attentionCount([
        { result: "ok" },
        { result: "attention_needed" },
        { result: "not_applicable" },
        { result: "attention_needed" },
      ]),
    ).toBe(2);
    expect(attentionCount([])).toBe(0);
  });
});

describe("which photos are worth sending", () => {
  const photoTypes = ["image/jpeg", "image/png", "image/webp"];

  it("refuses a type the server would refuse, before the transfer", () => {
    expect(uploadRefusal({ type: "image/heic", size: 1000 }, photoTypes)).toBe(
      "type",
    );
    expect(
      uploadRefusal({ type: "application/pdf", size: 1000 }, photoTypes),
    ).toBe("type");
  });

  it("refuses a file over the server's ceiling", () => {
    expect(
      uploadRefusal({ type: "image/jpeg", size: 11 * 1024 * 1024 }, photoTypes),
    ).toBe("tooLarge");
  });

  it("lets an ordinary phone photo through", () => {
    expect(
      uploadRefusal({ type: "image/jpeg", size: 3 * 1024 * 1024 }, photoTypes),
    ).toBeNull();
  });
});

describe("visitBlocker", () => {
  it("names a draft contract", () => {
    expect(visitBlocker({ current_contract: { status: "draft" } })).toBe(
      "draft",
    );
  });

  it("is null for an active contract", () => {
    expect(visitBlocker({ current_contract: { status: "active" } })).toBeNull();
  });

  it("names a lift with no contract", () => {
    expect(visitBlocker({ current_contract: null })).toBe("none");
  });

  it("does not block on a contract whose status it was not told", () => {
    expect(visitBlocker({ current_contract: {} })).toBeNull();
  });

  it("names a contract that is over, however it ended", () => {
    for (const status of ["expired", "terminated", "renewed"]) {
      expect(visitBlocker({ current_contract: { status } })).toBe("ended");
    }
  });
});

describe("answering the rest of a section yes", () => {
  it("answers only the rows nobody has answered", () => {
    const checklist: Checklist = {
      "p1-1": { result: "attention_needed", note: "blades loose" },
      "p1-2": { result: "not_applicable", note: "" },
    };
    const { next, filled } = fillUnanswered(MONTHLY_IDS, checklist);

    expect(filled).toEqual(["p1-3"]);
    expect(next["p1-1"]).toEqual({
      result: "attention_needed",
      note: "blades loose",
    });
    expect(next["p1-2"]).toEqual({ result: "not_applicable", note: "" });
    expect(next["p1-3"]).toEqual({ result: "ok", note: "" });
  });

  it("touches only the section it was asked about", () => {
    const sixMonthly = formSections(TEMPLATE, "p6");
    const firstSection = sixMonthly[0]?.items.map((item) => item.id) ?? [];
    const { next } = fillUnanswered(firstSection, {});
    expect(answeredCount(sectionItemIds(sixMonthly), next)).toBe(3);
    expect(next["p6-1"]).toBeUndefined();
  });

  it("has nothing to do on a full section", () => {
    expect(fillUnanswered(MONTHLY_IDS, allOk(MONTHLY_IDS)).filled).toEqual([]);
  });

  it("is undone for the rows it filled, and leaves the rest", () => {
    const before: Checklist = {
      "p1-1": { result: "attention_needed", note: "blades loose" },
    };
    const { next, filled } = fillUnanswered(MONTHLY_IDS, before);
    expect(unfill(next, filled)).toEqual(before);
  });

  it("does not undo a row the person has changed since", () => {
    const { next, filled } = fillUnanswered(MONTHLY_IDS, {});
    const edited: Checklist = {
      ...next,
      "p1-1": { result: "attention_needed", note: "frayed" },
      "p1-2": { result: "ok", note: "checked twice" },
    };
    const undone = unfill(edited, filled);

    expect(undone["p1-1"]).toEqual({
      result: "attention_needed",
      note: "frayed",
    });
    expect(undone["p1-2"]).toEqual({ result: "ok", note: "checked twice" });
    expect(answeredCount(MONTHLY_IDS, undone)).toBe(2);
  });
});

describe("reading a recorded visit", () => {
  it("groups a form visit by section, rows in their copied order", () => {
    const groups = groupAnswers([
      { id: "c", label: "sheave", section: "6 Aylik", order: 4, result: "ok" },
      {
        id: "b",
        label: "light",
        section: "Aylik",
        order: 2,
        result: "attention_needed",
      },
      { id: "a", label: "fan", section: "Aylik", order: 1, result: "ok" },
    ]);
    expect(groups.map((group) => group.section)).toEqual(["Aylik", "6 Aylik"]);
    expect(groups[0]?.items.map((item) => item.label)).toEqual([
      "fan",
      "light",
    ]);
  });

  it("reads a visit from before the form under the one section the server gave it", () => {
    const groups = groupAnswers([
      { id: "2", label: "Halatlar", section: "Bakim", order: 2, result: "ok" },
      { id: "1", label: "Fren", section: "Bakim", order: 1, result: "ok" },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((item) => item.label)).toEqual([
      "Fren",
      "Halatlar",
    ]);
  });

  it("shows a time of day without its seconds", () => {
    expect(timeOfDay("09:10:00")).toBe("09:10");
    expect(timeOfDay("09:10")).toBe("09:10");
    expect(timeOfDay(null)).toBe("");
  });
});

describe("the technician's own signature", () => {
  it("is owed by a technician completing a visit on the form", () => {
    expect(
      technicianSignatureBlocker("completed", "technician", "p1", false),
    ).toBe("ink");
    expect(
      technicianSignatureBlocker("completed", "technician", "p1", true),
    ).toBeNull();
  });

  it("is not owed when the office types a visit in for a technician", () => {
    expect(
      technicianSignatureBlocker("completed", "operations", "p1", false),
    ).toBeNull();
    expect(
      technicianSignatureBlocker("completed", "owner", "p1", false),
    ).toBeNull();
  });

  it("is not owed on a visit that was cut short", () => {
    expect(
      technicianSignatureBlocker("incomplete", "technician", "p1", false),
    ).toBeNull();
    expect(
      technicianSignatureBlocker("access_denied", "technician", null, false),
    ).toBeNull();
  });
});
