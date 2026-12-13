import { describe, expect, it } from "vitest";
import { listParams, listSearchSchema } from "@/lib/list-search";
import { contractFilters, endingWithinFilter } from "@/screens/list-searches";

describe("ending within N days", () => {
  const filters = [endingWithinFilter(() => "2026-12-13")];

  it("asks the endpoint for the two dates of the window", () => {
    expect(listParams({ ending_within: "60d" }, filters)).toEqual({
      page: 1,
      page_size: 25,
      end_date_after: "2026-12-13",
      end_date_before: "2027-02-11",
    });
  });

  it("keeps the choice, not the dates, in the URL", () => {
    expect(listSearchSchema(filters)({ ending_within: "30d" })).toEqual({ ending_within: "30d" });
  });

  it("drops a horizon the list does not offer", () => {
    expect(listSearchSchema(filters)({ ending_within: "45d" })).toEqual({});
  });

  it("is offered on the contract list", () => {
    expect(contractFilters.map((filter) => filter.param)).toContain("ending_within");
  });

  it("leaves the other filters as they were", () => {
    expect(listParams({ status: "active" }, contractFilters)).toEqual({
      page: 1,
      page_size: 25,
      status: "active",
    });
  });
});
