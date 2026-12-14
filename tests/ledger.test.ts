import { describe, expect, it } from "vitest";
import { activeNavTo } from "@/components/layout/nav-config";
import { absAmount, allocate, balanceSide, canAdminLedger, canReadLedger, canRecordMoney } from "@/lib/ledger";

describe("ledger roles", () => {
  it("lets the owner, admin and accountant read the books", () => {
    expect(canReadLedger("owner")).toBe(true);
    expect(canReadLedger("admin")).toBe(true);
    expect(canReadLedger("accountant")).toBe(true);
    expect(canReadLedger("operations")).toBe(false);
    expect(canReadLedger("technician")).toBe(false);
  });
  it("lets operations record money without reading the books", () => {
    expect(canRecordMoney("operations")).toBe(true);
    expect(canRecordMoney("technician")).toBe(false);
  });
  it("keeps manual entries, transfers and openings to the owner and accountant", () => {
    expect(canAdminLedger("owner")).toBe(true);
    expect(canAdminLedger("accountant")).toBe(true);
    expect(canAdminLedger("admin")).toBe(false);
    expect(canAdminLedger("operations")).toBe(false);
  });
});

describe("balanceSide", () => {
  it("reads a positive balance as owed to the firm", () => {
    expect(balanceSide("12.50")).toBe("receivable");
    expect(balanceSide("-3.00")).toBe("payable");
    expect(balanceSide("0.00")).toBe("settled");
  });
  it("drops the sign for display", () => {
    expect(absAmount("-800.00")).toBe("800.00");
    expect(absAmount("800.00")).toBe("800.00");
  });
});

describe("allocate", () => {
  const invoices = [
    { id: "a", remaining: "100.00" },
    { id: "b", remaining: "250.50" },
  ];
  it("pays the oldest first, never above a remainder", () => {
    expect(allocate(150, invoices)).toEqual([
      { invoice: "a", amount: "100.00" },
      { invoice: "b", amount: "50.00" },
    ]);
  });
  it("leaves what is left over unallocated", () => {
    expect(allocate(400, invoices)).toEqual([
      { invoice: "a", amount: "100.00" },
      { invoice: "b", amount: "250.50" },
    ]);
  });
  it("is exact in cents", () => {
    expect(allocate(0.3, [{ id: "a", remaining: "0.10" }, { id: "b", remaining: "0.20" }])).toEqual([
      { invoice: "a", amount: "0.10" },
      { invoice: "b", amount: "0.20" },
    ]);
  });
  it("allocates nothing for nothing", () => {
    expect(allocate(0, invoices)).toEqual([]);
  });
});

describe("activeNavTo", () => {
  const items = [{ to: "/finance" }, { to: "/finance/accounts" }, { to: "/plan" }];
  it("picks the deepest item the path sits under", () => {
    expect(activeNavTo("/finance/accounts/1", items)).toBe("/finance/accounts");
    expect(activeNavTo("/finance", items)).toBe("/finance");
    expect(activeNavTo("/finance/settings", items)).toBe("/finance");
  });
  it("matches on a segment boundary only", () => {
    expect(activeNavTo("/plans", items)).toBeNull();
    expect(activeNavTo("/plan/calendar", items)).toBe("/plan");
  });
});
