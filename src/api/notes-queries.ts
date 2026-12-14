/**
 * F6: cheques and promissory notes, received from customers or given to
 * suppliers. Every move that changes money posts to the ledger on the server.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";
import type { ListParams, Paginated } from "@/api/queries";

type Schemas = components["schemas"];

export type Note = Schemas["Note"];
export type NoteStatus = Schemas["NoteStatus"];
export type NoteCreate = Schemas["NoteCreateRequest"];
export type NoteMove = Schemas["NoteMoveRequest"];

export const noteKeys = {
  all: ["notes"] as const,
  list: (params: ListParams) => ["notes", "list", params] as const,
};

export function notesQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: noteKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Note>>("/notes/", { query: { page_size: 100, ...params }, signal }),
    placeholderData: (previous) => previous,
  });
}

export function createNote(body: NoteCreate, idempotencyKey: string) {
  return api.post<Note>("/notes/", body, { idempotencyKey });
}

export function moveNote(id: string, body: NoteMove, idempotencyKey: string) {
  return api.post<Note>(`/notes/${id}/move/`, body, { idempotencyKey });
}

/** Where a note may go from each status; mirrors apps/notes/models.py MOVES. */
export const NOTE_MOVES: Partial<Record<NoteStatus, NoteStatus[]>> = {
  in_hand: ["at_bank", "endorsed", "collected", "bounced", "returned"],
  at_bank: ["in_hand", "collected", "bounced"],
  endorsed: ["bounced"],
  given: ["paid", "bounced", "returned"],
};

export const OPEN_NOTE_STATUSES: NoteStatus[] = ["in_hand", "at_bank", "given"];
