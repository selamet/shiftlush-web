/**
 * The notice stack's one piece of logic: what happens when a notice is raised.
 * Rendering is covered by the smoke check; this is the part with rules.
 */
import { describe, expect, it } from "vitest";
import { DURATION, MAX_VISIBLE, push, type ToastRecord } from "@/lib/toast";

describe("raising a notice", () => {
  it("adds it with the duration its tone gets", () => {
    const stack = push([], "error", "Could not save", {}, 1);
    expect(stack).toHaveLength(1);
    expect(stack[0]).toMatchObject({ id: 1, tone: "error", duration: DURATION.error, revision: 0 });
  });

  it("refreshes an identical notice instead of stacking a second", () => {
    const once = push([], "error", "No connection", {}, 1);
    const twice = push(once, "error", "No connection", {}, 2);

    expect(twice).toHaveLength(1);
    expect(twice[0]).toMatchObject({ id: 1, revision: 1 });
  });

  it("keeps notices that differ in tone or in their second line", () => {
    let stack: ToastRecord[] = push([], "error", "Could not save", {}, 1);
    stack = push(stack, "warning", "Could not save", {}, 2);
    stack = push(stack, "error", "Could not save", { description: "Reference: abc" }, 3);
    expect(stack.map((record) => record.id)).toEqual([1, 2, 3]);
  });

  it("drops the oldest once the stack is full", () => {
    let stack: ToastRecord[] = [];
    for (let id = 1; id <= MAX_VISIBLE + 2; id++) stack = push(stack, "info", `Notice ${id}`, {}, id);

    expect(stack).toHaveLength(MAX_VISIBLE);
    expect(stack[0]?.id).toBe(3);
  });
});
