/**
 * F8: the finance reports — day-end, receivables aging, staff collections and
 * the maintenance matrix. Each also comes as a CSV the server builds, so the
 * figures in the file are the figures on screen.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";

type Schemas = components["schemas"];

export type DayEnd = Schemas["DayEnd"];
export type FlowLine = Schemas["FlowLine"];
export type AgingRow = Schemas["AgingRow"];
export type StaffRow = Schemas["StaffRow"];
export type MatrixRow = Schemas["MatrixRow"];
export type MatrixMark = MatrixRow["months"][string];

export type ReportKind =
  "day-end" | "aging" | "staff-collections" | "maintenance-matrix";
export type ReportParams = Record<string, string | number | undefined>;

export const financeReportKeys = {
  all: ["finance-reports"] as const,
  one: (kind: ReportKind, params: ReportParams) =>
    ["finance-reports", kind, params] as const,
};

function path(kind: ReportKind): string {
  return `/ledger/finance/${kind}/`;
}

function report<T>(kind: ReportKind, params: ReportParams, enabled: boolean) {
  return queryOptions({
    queryKey: financeReportKeys.one(kind, params),
    queryFn: ({ signal }) => api.get<T>(path(kind), { query: params, signal }),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export const dayEndQuery = (date: string, enabled = true) =>
  report<DayEnd[]>("day-end", { date }, enabled);
export const agingQuery = (asOf: string, enabled = true) =>
  report<AgingRow[]>("aging", { as_of: asOf }, enabled);
export const staffCollectionsQuery = (
  start: string,
  end: string,
  enabled = true,
) => report<StaffRow[]>("staff-collections", { start, end }, enabled);
export const maintenanceMatrixQuery = (year: number, enabled = true) =>
  report<MatrixRow[]>("maintenance-matrix", { year }, enabled);

/** The CSV of one report, saved under a name that says which and when. */
export async function downloadReport(
  kind: ReportKind,
  params: ReportParams,
  filename: string,
) {
  const blob = await api.getFile(path(kind), {
    query: { ...params, export: "csv" },
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
