/**
 * F7: the firm's SMS account and switches, a test message, bulk sends and the
 * log. The provider is the firm's own; nothing goes out until it is set up
 * and the event is turned on.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";
import type { ListParams, Paginated } from "@/api/queries";

type Schemas = components["schemas"];

export type MessagingSettings = Schemas["MessagingSettings"];
export type MessagingSettingsWrite = Schemas["PatchedMessagingSettingsWriteRequest"];
export type EventTemplate = Schemas["EventTemplate"];
export type SmsMessage = Schemas["SmsMessage"];
export type BulkSms = Schemas["BulkSmsRequest"];
export type BulkResult = Schemas["BulkResult"];

export const messagingKeys = {
  all: ["messaging"] as const,
  settings: ["messaging", "settings"] as const,
  balance: ["messaging", "balance"] as const,
  messages: (params: ListParams) => ["messaging", "messages", params] as const,
};

export function messagingSettingsQuery() {
  return queryOptions({
    queryKey: messagingKeys.settings,
    queryFn: ({ signal }) => api.get<MessagingSettings>("/messaging/settings/", { signal }),
  });
}

export function saveMessagingSettings(body: MessagingSettingsWrite) {
  return api.patch<MessagingSettings>("/messaging/settings/", body);
}

export function balanceQuery(enabled: boolean) {
  return queryOptions({
    queryKey: messagingKeys.balance,
    queryFn: ({ signal }) => api.get<Schemas["Balance"]>("/messaging/balance/", { signal }),
    enabled,
    staleTime: 60_000,
  });
}

export function sendTestSms(phone: string, idempotencyKey: string) {
  return api.post<SmsMessage>("/messaging/test/", { phone }, { idempotencyKey });
}

export function sendBulkSms(body: BulkSms, idempotencyKey?: string) {
  return api.post<BulkResult>("/messaging/bulk/", body, idempotencyKey ? { idempotencyKey } : {});
}

export function smsMessagesQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: messagingKeys.messages(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<SmsMessage>>("/messaging/messages/", { query: { page_size: 50, ...params }, signal }),
    placeholderData: (previous) => previous,
  });
}
