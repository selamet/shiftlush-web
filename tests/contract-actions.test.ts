/**
 * What a contract screen offers, by the state the contract is in.
 *
 * Every one of these was once a button shown in every status: renewing a
 * terminated contract, terminating one already renewed. The server refuses
 * some and quietly accepts others, which is worse.
 */
import { describe, expect, it } from "vitest";
import {
  contractActions,
  endCountdown,
  renewalCanActivate,
  renewalDatesValid,
} from "@/lib/contract";

describe("what is offered on a contract", () => {
  it("offers a draft everything but renewal", () => {
    expect(contractActions("draft", "owner")).toEqual({
      activate: true,
      edit: true,
      renew: false,
      terminate: true,
      elevators: true,
    });
  });

  it("offers an active contract editing, renewal and termination", () => {
    expect(contractActions("active", "operations")).toEqual({
      activate: false,
      edit: true,
      renew: true,
      terminate: true,
      elevators: true,
    });
  });

  it("offers an expired contract renewal and nothing else", () => {
    expect(contractActions("expired", "admin")).toEqual({
      activate: false,
      edit: false,
      renew: true,
      terminate: false,
      elevators: false,
    });
  });

  it("offers nothing on a closed contract: it is a record", () => {
    const nothing = {
      activate: false,
      edit: false,
      renew: false,
      terminate: false,
      elevators: false,
    };
    expect(contractActions("terminated", "owner")).toEqual(nothing);
    expect(contractActions("renewed", "owner")).toEqual(nothing);
  });

  it("offers nothing to a role that may not write contracts", () => {
    const nothing = {
      activate: false,
      edit: false,
      renew: false,
      terminate: false,
      elevators: false,
    };
    expect(contractActions("active", "accountant")).toEqual(nothing);
    expect(contractActions("draft", "technician")).toEqual(nothing);
    expect(contractActions("active", null)).toEqual(nothing);
  });
});

describe("how the end of the term reads", () => {
  it("counts down while the end is ahead", () => {
    expect(endCountdown("active", 18)).toEqual({ key: "daysToEnd", count: 18 });
  });

  it("says today on the last day", () => {
    expect(endCountdown("active", 0)).toEqual({ key: "endsToday", count: 0 });
  });

  it("counts up once it has passed, never a negative number", () => {
    expect(endCountdown("expired", -5)).toEqual({ key: "endedDaysAgo", count: 5 });
    expect(endCountdown("active", -1)).toEqual({ key: "endedDaysAgo", count: 1 });
  });

  it("says nothing for a contract closed early, or with no end date", () => {
    expect(endCountdown("terminated", 40)).toBeNull();
    expect(endCountdown("renewed", -3)).toBeNull();
    expect(endCountdown("active", null)).toBeNull();
  });
});

describe("a renewal's dates", () => {
  it("needs both, the end after the start", () => {
    expect(renewalDatesValid("2027-01-01", "2027-12-31")).toBe(true);
    expect(renewalDatesValid("2027-01-01", "2027-01-01")).toBe(false);
    expect(renewalDatesValid("2027-06-01", "2027-01-01")).toBe(false);
    expect(renewalDatesValid("", "2027-01-01")).toBe(false);
    expect(renewalDatesValid("2027-01-01", "")).toBe(false);
  });
});

describe("renewalCanActivate", () => {
  it("activates when the lifts and the terms are carried", () => {
    expect(renewalCanActivate(true, true, 3)).toBe(true);
  });

  it("cannot activate a successor that would cover nothing", () => {
    expect(renewalCanActivate(false, true, 3)).toBe(false);
    expect(renewalCanActivate(true, true, 0)).toBe(false);
  });

  it("cannot activate a successor that would have no VAT rate", () => {
    expect(renewalCanActivate(true, false, 3)).toBe(false);
  });
});
