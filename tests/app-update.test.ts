/**
 * When the app says a new version is ready.
 *
 * Two ways to get this wrong, both invisible until a deploy: saying it on a
 * first visit, when the "new" worker is the only one there has ever been, and
 * not saying it for a build that was already waiting when the page loaded —
 * which is the common case, the deploy having happened overnight.
 */
import { describe, expect, it } from "vitest";
import {
  CHECK_INTERVAL_MS,
  dueForCheck,
  watchForUpdate,
  type RegistrationLike,
  type WorkerLike,
} from "@/lib/app-update";

function worker(state: string) {
  const listeners: (() => void)[] = [];
  const self: WorkerLike & { become(next: string): void } = {
    state,
    postMessage: () => undefined,
    addEventListener: (_type, listener) => void listeners.push(listener),
    become(next) {
      self.state = next;
      for (const listener of listeners) listener();
    },
  };
  return self;
}

function registration(initial: Partial<Pick<RegistrationLike, "waiting" | "installing">> = {}) {
  const listeners: (() => void)[] = [];
  const self: RegistrationLike & { find(next: WorkerLike): void } = {
    waiting: initial.waiting ?? null,
    installing: initial.installing ?? null,
    update: () => Promise.resolve(),
    addEventListener: (_type, listener) => void listeners.push(listener),
    find(next) {
      self.installing = next;
      for (const listener of listeners) listener();
    },
  };
  return self;
}

describe("noticing a newer build", () => {
  it("says so for a build already waiting when the page loaded", () => {
    const waiting = worker("installed");
    const seen: WorkerLike[] = [];
    watchForUpdate(registration({ waiting }), () => true, (found) => seen.push(found));
    expect(seen).toEqual([waiting]);
  });

  it("says so when a build found while the page is open finishes installing", () => {
    const reg = registration();
    const seen: WorkerLike[] = [];
    watchForUpdate(reg, () => true, (found) => seen.push(found));

    const next = worker("installing");
    reg.find(next);
    expect(seen).toEqual([]);

    reg.waiting = next;
    next.become("installed");
    expect(seen).toEqual([next]);
  });

  it("follows a build that was half way through installing at load", () => {
    const next = worker("installing");
    const reg = registration({ installing: next });
    const seen: WorkerLike[] = [];
    watchForUpdate(reg, () => true, (found) => seen.push(found));

    reg.waiting = next;
    next.become("installed");
    expect(seen).toEqual([next]);
  });

  it("says nothing on a first visit: no page is on an older build", () => {
    const reg = registration();
    const seen: WorkerLike[] = [];
    watchForUpdate(reg, () => false, (found) => seen.push(found));

    const first = worker("installing");
    reg.find(first);
    first.become("installed");
    first.become("activated");
    expect(seen).toEqual([]);
  });

  it("says nothing for a build that failed to install", () => {
    const reg = registration();
    const seen: WorkerLike[] = [];
    watchForUpdate(reg, () => true, (found) => seen.push(found));

    const broken = worker("installing");
    reg.find(broken);
    broken.become("redundant");
    expect(seen).toEqual([]);
  });
});

describe("asking for a newer build", () => {
  it("waits out the interval between checks", () => {
    expect(dueForCheck(1000, 1000 + CHECK_INTERVAL_MS - 1)).toBe(false);
    expect(dueForCheck(1000, 1000 + CHECK_INTERVAL_MS)).toBe(true);
  });
});
