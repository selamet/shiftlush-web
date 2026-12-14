import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("@/api/ledger-queries", () => ({ createFieldCollection: (...args: unknown[]) => create(...args) }));

import { sendFieldCollection } from "@/lib/field-collection-outbox";
import type { OutboxEntry } from "@/lib/outbox";

function entry(progress: OutboxEntry["progress"] = { photosDone: 0 }): OutboxEntry {
  return {
    id: "key-1",
    userId: "u1",
    kind: "field-collection",
    label: "Site",
    body: { customer: "c1", amount: "100.00", method: "cash" },
    photos: [],
    createdAt: 0,
    state: "pending",
    attempts: 0,
    nextAttemptAt: 0,
    progress,
  };
}

describe("sendFieldCollection", () => {
  beforeEach(() => create.mockReset());

  it("sends under the entry's id and saves what was created", async () => {
    create.mockResolvedValue({ id: "col-1" });
    const save = vi.fn();
    await sendFieldCollection(entry(), save);
    expect(create).toHaveBeenCalledWith({ customer: "c1", amount: "100.00", method: "cash" }, "key-1");
    expect(save).toHaveBeenCalledWith({ photosDone: 0, recordId: "col-1" });
  });

  it("sends nothing again once the collection exists", async () => {
    await sendFieldCollection(entry({ photosDone: 0, recordId: "col-1" }), vi.fn());
    expect(create).not.toHaveBeenCalled();
  });
});
