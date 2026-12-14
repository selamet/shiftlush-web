/**
 * F12: the assistant. Answers questions about the firm's own records with
 * read-only tools on the server, and names the records it used.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";

type Schemas = components["schemas"];

export type AssistantAnswer = Schemas["Answer"];
export type AssistantSource = Schemas["Source"];
export type AssistantTurn = Schemas["TurnRequest"];
export type AssistantSettings = Schemas["AssistantSettings"];

export const assistantKeys = {
  all: ["assistant"] as const,
  settings: ["assistant", "settings"] as const,
};

export function askAssistant(question: string, history: AssistantTurn[]) {
  return api.post<AssistantAnswer>("/assistant/ask/", { question, history });
}

export function assistantSettingsQuery() {
  return queryOptions({
    queryKey: assistantKeys.settings,
    queryFn: ({ signal }) => api.get<AssistantSettings>("/assistant/settings/", { signal }),
  });
}

export function updateAssistantSettings(enabled: boolean) {
  return api.patch<AssistantSettings>("/assistant/settings/", { enabled });
}
