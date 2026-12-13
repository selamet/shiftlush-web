/**
 * What a "Hayır" answer leads to (GH-154): the office's notice, the fault
 * opened from the visit, and a refused visit corrected from the outbox.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import type { TFunction } from "i18next";
import { ApiError } from "@/api/client";
import type { AppNotification } from "@/api/queries";
import i18n from "@/lib/i18n";
import { describeNotification, notificationTarget } from "@/lib/notifications";
import { addEntry, attemptEntry, canRequeue, listEntries, requeueEntry } from "@/lib/outbox";
import { flaggedLines, refusedFieldKeys } from "@/lib/visit";

const t = i18n.t as unknown as TFunction;
const NOW = 1_800_000_000_000;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

function attention(data: Record<string, unknown>): AppNotification {
  return {
    id: "n1",
    kind: "visit_attention" as AppNotification["kind"],
    subject_type: "maintenance_visit",
    subject_id: "v1",
    data,
    read_at: null,
    created_at: "2026-12-13T06:00:00Z",
  };
}

const facts = {
  elevator_name: "A1",
  building_name: "Dadaş Konakları",
  visit_date: "2026-12-11",
  technician_name: "Ali Usta",
};

describe("the visit_attention notice", () => {
  it("reads as the e-mail does, naming the items", () => {
    const words = describeNotification(
      attention({ ...facts, count: 2, items: ["Kabin aydınlatması", "Kat butonu"] }),
      t,
    );

    expect(words.known).toBe(true);
    expect(words.title).toBe('Bakımda "Hayır" işaretlendi: A1 (Dadaş Konakları)');
    expect(words.body).toBe(
      'Dadaş Konakları · A1 için 11.12.2026 tarihli bakımda 2 madde "Hayır" olarak işaretlendi (Ali Usta). ' +
        "Maddeler: Kabin aydınlatması, Kat butonu. Gerekiyorsa bakım kaydından arıza açabilirsiniz.",
    );
  });

  it("says 'and others' when the server sent only the first few", () => {
    const { body } = describeNotification(attention({ ...facts, count: 7, items: ["a", "b"] }), t);

    expect(body).toContain("Maddeler: a, b ve diğerleri.");
  });

  it("falls back without a count", () => {
    expect(describeNotification(attention({ ...facts }), t).known).toBe(false);
  });

  it("leads to the visit", () => {
    expect(notificationTarget(attention({}))).toEqual({
      to: "/maintenance-visits/$id",
      params: { id: "v1" },
    });
  });
});

describe("a fault from a visit", () => {
  it("lists the flagged answers, with the technician's note", () => {
    const lines = flaggedLines([
      { result: "ok", label: "Fren" },
      { result: "attention_needed", label: "Kabin aydınlatması", note: "Lamba yanık" },
      { result: "attention_needed", label: "Kat butonu" },
      { result: "not_applicable", label: "Kapı" },
    ]);

    expect(lines).toEqual(["Kabin aydınlatması — Lamba yanık", "Kat butonu"]);
  });
});

describe("a refused visit in the outbox", () => {
  const entry = {
    id: "old-key",
    userId: "u1",
    kind: "maintenance-visit" as const,
    label: "A1",
    body: { elevator: "e1", visit_date: "2026-12-20", work_notes: "" },
    photos: [],
  };
  const refusal = new ApiError({
    code: "VALIDATION_ERROR",
    status: 400,
    requestId: "r1",
    details: [
      { field: "visit_date", code: "VISIT_DATE_IN_FUTURE" },
      { field: "items.3.result", code: "invalid" },
      { field: "items.4.result", code: "invalid" },
    ],
  });

  it("keeps the fields the server named, once each", async () => {
    const stored = await addEntry(entry, NOW);
    await attemptEntry(stored, async () => {
      throw refusal;
    }, NOW);

    const [refused] = await listEntries("u1");

    expect(refused.state).toBe("needs-attention");
    expect(refused.error?.fields).toEqual(["visit_date", "items.3.result", "items.4.result"]);
    expect(refusedFieldKeys(refused.error?.fields ?? [])).toEqual([
      "visit.fields.visitDate",
      "visit.fields.checked",
    ]);
    expect(canRequeue(refused)).toBe(true);
  });

  it("goes back in line corrected, under a new key", async () => {
    const stored = await addEntry(entry, NOW);
    await attemptEntry(stored, async () => {
      throw refusal;
    }, NOW);
    const [refused] = await listEntries("u1");

    const next = await requeueEntry(refused, { visit_date: "2026-12-12" }, NOW + 5, () => "new-key");

    const entries = await listEntries("u1");
    expect(entries.map((one) => one.id)).toEqual(["new-key"]);
    expect(next.state).toBe("pending");
    expect(next.error).toBeUndefined();
    expect(next.attempts).toBe(0);
    expect(next.nextAttemptAt).toBe(NOW + 5);
    expect(next.body).toEqual({ elevator: "e1", visit_date: "2026-12-12", work_notes: "" });
  });

  it("is not offered once the record reached the server", async () => {
    const stored = await addEntry(entry, NOW);
    const reached = { ...stored, state: "needs-attention" as const, progress: { photosDone: 0, recordId: "v1" } };

    expect(canRequeue(reached)).toBe(false);
    expect(canRequeue(stored)).toBe(false);
  });
});
