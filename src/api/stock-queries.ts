/**
 * Stock (F4): the part catalogue, the main store and the vans, what each holds,
 * purchases owed to suppliers, and parts used on faults and visits.
 *
 * Writes that move stock carry an Idempotency-Key: a press repeated on a poor
 * connection must not book the same parts twice.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";
import type { ListParams, Paginated } from "@/api/queries";

type Schemas = components["schemas"];

export type Part = Schemas["Part"];
export type PartWrite = Schemas["PartRequest"];
export type PartUnit = Schemas["PartUnit"];
export type Store = Schemas["Store"];
export type StockLevel = Schemas["StockLevel"];
export type Purchase = Schemas["Purchase"];
export type PurchaseCreate = Schemas["PurchaseCreateRequest"];
export type PartUsage = Schemas["PartUsage"];
export type StockReport = Schemas["Report"];
export type StockReportRow = Schemas["ReportRow"];

/** A fault or a visit: the job a part was used on. */
export type Job = { fault: string } | { visit: string };

export const stockKeys = {
  all: ["stock"] as const,
  parts: (params: ListParams) => ["stock", "parts", params] as const,
  stores: ["stock", "stores"] as const,
  levels: (params: ListParams) => ["stock", "levels", params] as const,
  purchases: (params: ListParams) => ["stock", "purchases", params] as const,
  report: ["stock", "report"] as const,
  usages: (job: Job) => ["stock", "usages", job] as const,
} as const;

const ALL = { page_size: 100 };

export function partsQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: stockKeys.parts(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Part>>("/stock/parts/", {
        query: { ...ALL, ...params },
        signal,
      }),
    placeholderData: (previous) => previous,
  });
}

export function createPart(body: PartWrite) {
  return api.post<Part>("/stock/parts/", body, {
    idempotencyKey: crypto.randomUUID(),
  });
}

export function updatePart(id: string, body: Partial<PartWrite>) {
  return api.patch<Part>(`/stock/parts/${id}/`, body);
}

export function storesQuery() {
  return queryOptions({
    queryKey: stockKeys.stores,
    queryFn: ({ signal }) =>
      api.get<Paginated<Store>>("/stock/stores/", { query: ALL, signal }),
  });
}

export function openVan(technician: string) {
  return api.post<Store>(
    "/stock/stores/",
    { technician },
    { idempotencyKey: crypto.randomUUID() },
  );
}

export function levelsQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: stockKeys.levels(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<StockLevel>>("/stock/levels/", {
        query: { ...ALL, ...params },
        signal,
      }),
  });
}

export function transferStock(
  body: Schemas["TransferRequest"],
  idempotencyKey: string,
) {
  return api.post<unknown>("/stock/transfers/", body, { idempotencyKey });
}

export function countStock(
  body: Schemas["CountRequest"],
  idempotencyKey: string,
) {
  return api.post<unknown>("/stock/counts/", body, { idempotencyKey });
}

export function purchasesQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: stockKeys.purchases(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Purchase>>("/stock/purchases/", {
        query: { ...ALL, ...params },
        signal,
      }),
  });
}

export function recordPurchase(body: PurchaseCreate, idempotencyKey: string) {
  return api.post<Purchase>("/stock/purchases/", body, { idempotencyKey });
}

export function cancelPurchase(id: string) {
  return api.post<Purchase>(`/stock/purchases/${id}/cancel/`, {});
}

export function stockReportQuery() {
  return queryOptions({
    queryKey: stockKeys.report,
    queryFn: ({ signal }) => api.get<StockReport>("/stock/report/", { signal }),
  });
}

export function usagesQuery(job: Job) {
  return queryOptions({
    queryKey: stockKeys.usages(job),
    queryFn: ({ signal }) =>
      api.get<Paginated<PartUsage>>("/stock/part-usages/", {
        query: { ...ALL, ...job },
        signal,
      }),
  });
}

export function recordPartUse(
  job: Job,
  part: string,
  quantity: string,
  idempotencyKey: string,
) {
  return api.post<PartUsage>(
    "/stock/part-usages/",
    { ...job, part, quantity },
    { idempotencyKey },
  );
}

export function takeBack(id: string) {
  return api.delete(`/stock/part-usages/${id}/`);
}
