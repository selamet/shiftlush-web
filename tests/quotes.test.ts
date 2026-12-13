import { describe, expect, it } from "vitest";
import { canReadQuotes, canWriteQuotes, quoteActions, quoteHasAmount } from "@/lib/quotes";

describe("quote roles", () => {
  it("lets the office write and the accountant read", () => {
    expect(canWriteQuotes("admin")).toBe(true);
    expect(canWriteQuotes("operations")).toBe(true);
    expect(canWriteQuotes("accountant")).toBe(false);
    expect(canReadQuotes("accountant")).toBe(true);
    expect(canReadQuotes("technician")).toBe(false);
    expect(canReadQuotes(null)).toBe(false);
  });
});

describe("quoteActions", () => {
  it("edits and sends a draft", () => {
    expect(quoteActions("draft", true)).toEqual(["edit", "send", "cancel"]);
  });
  it("records the answer to a sent quote", () => {
    expect(quoteActions("sent", true)).toEqual(["approve", "reject", "cancel"]);
  });
  it("offers nothing once decided, or to a reader", () => {
    expect(quoteActions("approved", true)).toEqual([]);
    expect(quoteActions("rejected", true)).toEqual([]);
    expect(quoteActions("cancelled", true)).toEqual([]);
    expect(quoteActions("draft", false)).toEqual([]);
  });
});

describe("quoteHasAmount", () => {
  it("needs labour or parts above zero", () => {
    expect(quoteHasAmount("0.00", "0.00")).toBe(false);
    expect(quoteHasAmount("0.00", "12.50")).toBe(true);
    expect(quoteHasAmount("100.00", null)).toBe(true);
  });
});
