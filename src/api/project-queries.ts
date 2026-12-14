/**
 * F11: installation and modernisation projects. Stages move forward only;
 * instalments post to the customer's account on their due date (server job).
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";
import type { ListParams, Paginated } from "@/api/queries";

type Schemas = components["schemas"];

export type Project = Schemas["Project"];
export type ProjectStage = Schemas["ProjectStage"];
export type ProjectStatus = Schemas["ProjectStatus"];
export type ProjectKind = Schemas["ProjectKind"];
export type ProjectCreate = Schemas["ProjectWriteRequest"];
export type ProjectStepWrite = Schemas["StepWriteRequest"];
export type ProjectHandover = Schemas["HandoverRequest"];

/** The fixed order; mirrors apps/projects/models.py STAGES. */
export const PROJECT_STAGES: ProjectStage[] = [
  "quote",
  "contract",
  "design",
  "manufacture",
  "installation",
  "testing",
  "handover",
];

export const projectKeys = {
  all: ["projects"] as const,
  list: (params: ListParams) => ["projects", "list", params] as const,
};

export function projectsQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: projectKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Project>>("/projects/", { query: { page_size: 100, ...params }, signal }),
    placeholderData: (previous) => previous,
  });
}

export function createProject(body: ProjectCreate, idempotencyKey: string) {
  return api.post<Project>("/projects/", body, { idempotencyKey });
}

export function advanceProject(id: string) {
  return api.post<Project>(`/projects/${id}/advance/`);
}

export function updateProjectStep(id: string, body: ProjectStepWrite) {
  return api.post<Project>(`/projects/${id}/step/`, body);
}

export function handOverProject(id: string, body: ProjectHandover) {
  return api.post<Project>(`/projects/${id}/handover/`, body);
}

export function cancelProject(id: string, reason: string) {
  return api.post<Project>(`/projects/${id}/cancel/`, { reason });
}
