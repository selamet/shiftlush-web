/**
 * Knowing that a newer build of the app is waiting, and switching to it.
 *
 * The service worker downloads a new build as soon as it is deployed and then
 * holds it back for as long as any tab of the app is open — which, for an app
 * people leave open all week, is indefinitely. Nothing here reloads on its
 * own: a technician may be half way down a form. It only finds out, says so,
 * and switches when asked.
 *
 * Written against the two small shapes below rather than the DOM types, so the
 * rules can be tested without a browser, and so nothing here runs — or is even
 * looked up — under Node, where the render smoke check imports this file.
 */
import { useSyncExternalStore } from "react";

export interface WorkerLike {
  state: string;
  postMessage(message: unknown): void;
  addEventListener(type: "statechange", listener: () => void): void;
}

export interface RegistrationLike {
  waiting: WorkerLike | null;
  installing: WorkerLike | null;
  update(): Promise<unknown>;
  addEventListener(type: "updatefound", listener: () => void): void;
}

/**
 * Calls `onReady` when a newer worker is installed and held back.
 *
 * `hasController` is what tells an update from a first visit: a page nothing
 * controls yet is installing its first worker, and there is no older build for
 * anyone to be stuck on.
 */
export function watchForUpdate(
  registration: RegistrationLike,
  hasController: () => boolean,
  onReady: (worker: WorkerLike) => void,
): void {
  function follow(worker: WorkerLike | null) {
    if (!worker) return;
    const check = () => {
      if (worker.state === "installed" && hasController()) onReady(registration.waiting ?? worker);
    };
    check();
    worker.addEventListener("statechange", check);
  }

  // Already waiting: deployed while the app was closed, or in another tab.
  if (registration.waiting && hasController()) onReady(registration.waiting);
  // Half way through installing when this page loaded.
  follow(registration.installing);
  // Found while this page is open.
  registration.addEventListener("updatefound", () => follow(registration.installing));
}

/** Often enough to hear of a deploy the same hour; not on every tab switch. */
export const CHECK_INTERVAL_MS = 60_000;

/** Whether it is worth asking the server for a newer build again. */
export function dueForCheck(lastCheckedAt: number, now: number): boolean {
  return now - lastCheckedAt >= CHECK_INTERVAL_MS;
}

// ---------------------------------------------------------------------------
// The one instance the app uses
// ---------------------------------------------------------------------------

let waiting: WorkerLike | null = null;
let started = false;
let switching = false;
const listeners = new Set<() => void>();

function setWaiting(worker: WorkerLike) {
  if (waiting === worker) return;
  waiting = worker;
  for (const listener of listeners) listener();
}

/**
 * Starts watching. Safe to call on every mount, and does nothing where there
 * is no service worker: Node, a browser without them, the dev server.
 */
export function startUpdateWatch(): void {
  if (started || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  started = true;
  const container = navigator.serviceWorker;

  void container.ready.then((registration) => {
    watchForUpdate(registration, () => container.controller !== null, setWaiting);

    let lastCheckedAt = Date.now();
    const check = () => {
      if (document.visibilityState !== "visible" || !dueForCheck(lastCheckedAt, Date.now())) return;
      lastCheckedAt = Date.now();
      // Offline, or the server is mid-deploy: the next check will do.
      registration.update().catch(() => undefined);
    };
    // A tab that comes back to the front is the moment somebody is about to
    // use it; the timer covers the tab that never leaves the front.
    document.addEventListener("visibilitychange", check);
    window.setInterval(check, CHECK_INTERVAL_MS);
  });
}

/**
 * Switches to the waiting build: tells it to take over, and reloads once it has.
 */
export function applyUpdate(): void {
  if (!waiting || switching) return;
  switching = true;
  let reloaded = false;
  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener("controllerchange", reload);
  waiting.postMessage({ type: "SKIP_WAITING" });
  // A worker that was replaced by a still newer one never answers. The reload
  // is what the person asked for either way.
  window.setTimeout(reload, 4000);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True once a newer build is waiting. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => waiting !== null,
    () => false,
  );
}
