/**
 * F10: where the technician's phone was when the work was recorded, and the
 * office's list of it.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";
import type { Paginated } from "@/api/queries";

type Schemas = components["schemas"];

export type CheckIn = Schemas["CheckIn"];
export type CheckInVerdict = CheckIn["verdict"];

export interface CheckInParams {
  verdict?: CheckInVerdict;
  page_size?: number;
}

export const checkInKeys = {
  all: ["check-ins"] as const,
  list: (params: CheckInParams) => ["check-ins", params] as const,
};

export function checkInsQuery(params: CheckInParams) {
  return queryOptions({
    queryKey: checkInKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<CheckIn>>("/check-ins/", { query: { page_size: 100, ...params }, signal }),
  });
}

export function recordCheckIn(body: Schemas["CheckInCreateRequest"], idempotencyKey: string) {
  return api.post<CheckIn>("/check-ins/", body, { idempotencyKey });
}
