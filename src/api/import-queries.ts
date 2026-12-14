/**
 * F13: bringing a firm's records in from a spreadsheet, and adding a
 * building's lifts in one go.
 */
import type { components } from "@/api/generated";
import { api } from "@/api/client";

type Schemas = components["schemas"];

export type ImportKind = Schemas["ImportKind"];
export type ImportResult = Schemas["ImportResult"];
export type ImportRow = Schemas["ImportRow"];
export type BulkElevators = Schemas["ElevatorBulkCreateRequest"];

export const IMPORT_KINDS: readonly ImportKind[] = [
  "customers",
  "contacts",
  "buildings",
  "elevators",
  "contracts",
  "openings",
];

/** The empty Excel sheet for one kind, saved to the user's downloads. */
export async function downloadTemplate(kind: ImportKind, filename: string) {
  const blob = await api.getFile("/imports/template/", { query: { kind } });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Checks the sheet; with `commit`, writes every row or none. */
export function sendImport(
  kind: ImportKind,
  file: File,
  commit: boolean,
  idempotencyKey?: string,
) {
  const body = new FormData();
  body.set("kind", kind);
  body.set("file", file);
  body.set("commit", commit ? "true" : "false");
  return api.post<ImportResult>(
    "/imports/",
    body,
    idempotencyKey ? { idempotencyKey } : {},
  );
}

export function addElevators(body: BulkElevators, idempotencyKey: string) {
  return api.post<Schemas["ElevatorBulkResult"]>("/elevators/bulk/", body, {
    idempotencyKey,
  });
}
