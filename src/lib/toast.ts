/**
 * Transient notices: the outcome of something the person just did.
 *
 * A store rather than a context, because the two places that most need to
 * raise a notice are not components: `useSubmit`'s failure handler, and
 * callbacks that run after the screen that started them has navigated away. A
 * "saved" raised from a form that then leaves must still be on screen at the
 * destination, which is exactly what a provider scoped to the form cannot do.
 *
 * What belongs here is an *event*. A standing condition — a draft contract, a
 * read-only role, a page that failed to load — stays an inline `Alert`: it has
 * to still be there when the person looks back.
 */
import { useSyncExternalStore } from "react";

export type ToastTone = "success" | "info" | "warning" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** A second line: what to do about it, or a support reference. */
  description?: string;
  action?: ToastAction;
  /** Milliseconds on screen. Defaults by tone; see `DURATION`. */
  duration?: number;
}

export interface ToastRecord extends ToastOptions {
  id: number;
  tone: ToastTone;
  title: string;
  duration: number;
  /** Bumped when the same notice is raised again, so its timer restarts. */
  revision: number;
}

/**
 * Longer for what has to be read and acted on. An error also stays while the
 * pointer or focus is on it — see the Toaster — so eight seconds is the floor,
 * not the limit.
 */
export const DURATION: Record<ToastTone, number> = {
  success: 4000,
  info: 5000,
  warning: 7000,
  error: 8000,
};

/** More than this and the stack covers the page it is reporting on. */
export const MAX_VISIBLE = 4;

type Listener = () => void;

let records: ToastRecord[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

function emit(next: ToastRecord[]) {
  records = next;
  for (const listener of listeners) listener();
}

/**
 * Adds a notice, or refreshes the one already saying the same thing.
 *
 * Tapping save five times on a dead connection is five identical failures.
 * Five identical boxes says nothing the first did not, and pushes everything
 * else off the stack.
 */
export function push(current: ToastRecord[], tone: ToastTone, title: string, options: ToastOptions, id: number): ToastRecord[] {
  const existing = current.find(
    (record) =>
      record.tone === tone &&
      record.title === title &&
      record.description === options.description,
  );
  if (existing) {
    return current.map((record) =>
      record === existing
        ? { ...record, ...options, duration: options.duration ?? DURATION[tone], revision: record.revision + 1 }
        : record,
    );
  }
  const record: ToastRecord = {
    ...options,
    id,
    tone,
    title,
    duration: options.duration ?? DURATION[tone],
    revision: 0,
  };
  // Oldest out first: the newest notice is the one about what was just done.
  return [...current, record].slice(-MAX_VISIBLE);
}

function raise(tone: ToastTone, title: string, options: ToastOptions = {}): number {
  if (!title) return 0;
  const id = nextId++;
  const next = push(records, tone, title, options, id);
  emit(next);
  return next.find((record) => record.tone === tone && record.title === title)?.id ?? id;
}

export const toast = {
  success: (title: string, options?: ToastOptions) => raise("success", title, options),
  info: (title: string, options?: ToastOptions) => raise("info", title, options),
  warning: (title: string, options?: ToastOptions) => raise("warning", title, options),
  error: (title: string, options?: ToastOptions) => raise("error", title, options),
  dismiss: (id: number) => emit(records.filter((record) => record.id !== id)),
  clear: () => emit([]),
};

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const EMPTY: ToastRecord[] = [];

export function useToasts(): ToastRecord[] {
  // The server snapshot is always empty: a notice is the answer to an action,
  // and nothing has been done yet in a page that is only being rendered.
  return useSyncExternalStore(subscribe, () => records, () => EMPTY);
}
