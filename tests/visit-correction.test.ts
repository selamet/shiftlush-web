import { describe, expect, it } from "vitest";
import { canCorrectVisits, picksVisitDate, sameDayVisitParams } from "@/lib/visit";
import { visitFilters } from "@/screens/list-searches";
import { listParams } from "@/lib/list-search";

describe("who corrects a recorded visit", () => {
  it("is the owner and the admin, as the server's maintenance_visit_edit says", () => {
    expect(canCorrectVisits("owner")).toBe(true);
    expect(canCorrectVisits("admin")).toBe(true);
    expect(canCorrectVisits("operations")).toBe(false);
    expect(canCorrectVisits("technician")).toBe(false);
    expect(canCorrectVisits(null)).toBe(false);
  });
});

describe("who picks the visit's day", () => {
  it("is the office, which types in paper forms after the fact", () => {
    expect(picksVisitDate("owner")).toBe(true);
    expect(picksVisitDate("admin")).toBe(true);
    expect(picksVisitDate("operations")).toBe(true);
  });

  it("is not the technician, whose visit happens today", () => {
    expect(picksVisitDate("technician")).toBe(false);
  });
});

describe("the same-day check", () => {
  it("asks for that lift's visits on that one day", () => {
    expect(sameDayVisitParams("lift-1", "2026-12-10")).toEqual({
      elevator: "lift-1",
      visit_date_after: "2026-12-10",
      visit_date_before: "2026-12-10",
      page_size: 5,
    });
  });
});

describe("the visit list filters", () => {
  it("pass the customer and the attention choice to the endpoint", () => {
    expect(listParams({ customer: "c-1", attention: "true" }, visitFilters)).toMatchObject({
      customer: "c-1",
      attention: "true",
    });
  });
});
