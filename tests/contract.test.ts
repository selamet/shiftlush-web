import { describe, expect, it } from "vitest";
import { canActivate, canWriteContracts, increaseValid, normalisePercent } from "@/lib/contract";

describe("canActivate", () => {
  it("lets a contract writer activate a draft", () => {
    expect(canActivate("draft", "owner")).toBe(true);
    expect(canActivate("draft", "admin")).toBe(true);
    expect(canActivate("draft", "operations")).toBe(true);
  });

  it("refuses anything that is not a draft", () => {
    expect(canActivate("active", "owner")).toBe(false);
    expect(canActivate("terminated", "owner")).toBe(false);
    expect(canActivate(undefined, "owner")).toBe(false);
  });

  it("refuses roles that cannot write contracts", () => {
    expect(canActivate("draft", "technician")).toBe(false);
    expect(canActivate("draft", "accountant")).toBe(false);
    expect(canActivate("draft", null)).toBe(false);
  });

  it("agrees with the write rule", () => {
    expect(canWriteContracts("operations")).toBe(true);
    expect(canWriteContracts("technician")).toBe(false);
  });
});

describe("renewal price rise", () => {
  it("accepts blank, whole and two-decimal percents, the Turkish comma included", () => {
    expect(increaseValid("")).toBe(true);
    expect(increaseValid("40")).toBe(true);
    expect(increaseValid("33,33")).toBe(true);
    expect(normalisePercent(" 33,33 ")).toBe("33.33");
  });

  it("refuses words, three decimals and more than 1000", () => {
    expect(increaseValid("kirk")).toBe(false);
    expect(increaseValid("1.234")).toBe(false);
    expect(increaseValid("1001")).toBe(false);
    expect(increaseValid("-5")).toBe(false);
  });
});
