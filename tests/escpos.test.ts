/**
 * F2: what a pocket printer receives, byte for byte where it matters.
 */
import { describe, expect, it } from "vitest";
import { EscPos, columnsFor, encode857, pair, wrap } from "@/lib/escpos";
import { toEscPos, toHtml, type Slip } from "@/lib/slip";
import { qrLabelSlip, receiptSlip } from "@/lib/slip-documents";

describe("PC857", () => {
  it("prints Turkish letters with the code page's bytes", () => {
    expect(encode857("ĞğİıŞşÇçÖöÜü")).toEqual([
      0xa6, 0xa7, 0x98, 0x8d, 0x9e, 0x9f, 0x80, 0x87, 0x99, 0x94, 0x9a, 0x81,
    ]);
  });

  it("spells the lira and drops Intl's non-breaking spaces", () => {
    expect(encode857("\u20ba450,00\u202fx\u00a0y")).toEqual(encode857("TL450,00 x y"));
  });

  it("keeps ASCII, and turns what the page lacks into a question mark", () => {
    expect(encode857("A1 中")).toEqual([0x41, 0x31, 0x20, 0x3f]);
  });
});

describe("lines", () => {
  it("knows how wide each roll is", () => {
    expect(columnsFor(58)).toBe(32);
    expect(columnsFor(80)).toBe(48);
  });

  it("wraps on words and cuts a word longer than a line", () => {
    expect(wrap("one two three", 7)).toEqual(["one two", "three"]);
    expect(wrap("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });

  it("puts a label and its value on one line when they fit", () => {
    expect(pair("Total", "450,00", 16)).toEqual(["Total     450,00"]);
    expect(pair("Label", "a much longer value", 12)).toEqual(["Label", "a much", "longer value"].map((l) => l.padStart(12)).map((l, i) => (i === 0 ? "Label" : l)));
  });
});

describe("the writer", () => {
  it("starts by selecting PC857 and ends with a cut", () => {
    const bytes = Array.from(new EscPos(58).line("x").cut().build());
    expect(bytes.slice(0, 5)).toEqual([0x1b, 0x40, 0x1b, 0x74, 13]);
    expect(bytes.slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });

  it("stores the QR's data with its length", () => {
    const url = "https://app.example/d/abc";
    const bytes = Array.from(new EscPos(80).qr(url).build());
    const store = bytes.findIndex((_, i) => bytes[i] === 0x31 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x30);
    expect(bytes[store - 2]).toBe(url.length + 3);
    expect(String.fromCharCode(...bytes.slice(store + 3, store + 3 + url.length))).toBe(url);
  });
});

describe("a slip", () => {
  const slip: Slip = {
    name: "slip",
    blocks: [
      { kind: "title", text: "Fiş" },
      { kind: "pair", label: "Toplam", value: "450,00 TL" },
      { kind: "text", text: "<b>not bold</b>" },
      { kind: "qr", data: "https://app.example/d/abc", caption: "Belge" },
    ],
  };

  it("draws the same blocks for the printer and the page", () => {
    const bytes = toEscPos(slip, 58);
    expect(bytes.length).toBeGreaterThan(40);
    const html = toHtml(slip, 58, () => "<svg></svg>");
    expect(html).toContain("size: 58mm auto");
    expect(html).toContain("&lt;b&gt;not bold&lt;/b&gt;");
    expect(html).toContain("<svg></svg>");
  });
});

describe("the documents", () => {
  const t = ((key: string) => key) as unknown as Parameters<typeof receiptSlip>[0]["t"];

  it("prints a receipt's amount, and says when it was cancelled", () => {
    const row = {
      id: "fc1", number: "T-000009", customer: "c1", customer_name: "Customer", amount: "750.00",
      currency: "TRY", method: "cash", date: "2026-11-10", note: "", visit: null, fault: null,
      cash_account: "ca3", cash_account_name: "Pocket", collected_by: "u3", collected_by_name: "Ali",
      cancelled_at: null, created_at: "2026-11-10T09:00:00Z",
    } as unknown as Parameters<typeof receiptSlip>[1];
    const live = receiptSlip({ t, companyName: "Firm" }, row);
    expect(live.blocks).toContainEqual({ kind: "pair", label: "slip.number", value: "T-000009" });
    expect(live.blocks.some((block) => block.kind === "heading" && block.text === "slip.cancelled")).toBe(false);
    const voided = receiptSlip({ t, companyName: "Firm" }, { ...row, cancelled_at: "2026-11-11T09:00:00Z" });
    expect(voided.blocks).toContainEqual({ kind: "heading", text: "slip.cancelled" });
  });

  it("puts the public fault page on a lift's label", () => {
    const lift = { name: "Left", building_name: "A", registration_number: "25-1" } as unknown as Parameters<
      typeof qrLabelSlip
    >[1];
    const label = qrLabelSlip({ t, companyName: "Firm" }, lift, "https://app.example/q/tok");
    expect(label.blocks).toContainEqual({ kind: "qr", data: "https://app.example/q/tok", caption: "slip.labelCaption" });
  });
});
