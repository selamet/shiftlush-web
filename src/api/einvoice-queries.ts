/**
 * F9: invoices sent as e-Fatura or e-Arsiv through the firm's integrator, and
 * its settings. Sending issues the draft with the integrator's number.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api } from "@/api/client";
import type { Paginated } from "@/api/queries";

type Schemas = components["schemas"];

export type EInvoice = Schemas["EInvoice"];
export type EInvoiceSettings = Schemas["EInvoiceSettings"];

export const einvoiceKeys = {
  all: ["e-invoices"] as const,
  settings: ["e-invoices", "settings"] as const,
  byDraft: (draft: string) => ["e-invoices", "draft", draft] as const,
};

export function einvoiceSettingsQuery() {
  return queryOptions({
    queryKey: einvoiceKeys.settings,
    queryFn: ({ signal }) => api.get<EInvoiceSettings>("/e-invoice/settings/", { signal }),
  });
}

export function saveEInvoiceSettings(body: Schemas["PatchedEInvoiceSettingsWriteRequest"]) {
  return api.patch<EInvoiceSettings>("/e-invoice/settings/", body);
}

/** The e-invoice a draft was sent as, if any. */
export function einvoiceForDraftQuery(draft: string) {
  return queryOptions({
    queryKey: einvoiceKeys.byDraft(draft),
    queryFn: async ({ signal }) => {
      const page = await api.get<Paginated<EInvoice>>("/e-invoices/", { query: { draft }, signal });
      return page.results[0] ?? null;
    },
  });
}

export function sendEInvoice(draft: string, idempotencyKey: string) {
  return api.post<EInvoice>("/e-invoices/", { draft }, { idempotencyKey });
}

export function refreshEInvoice(id: string) {
  return api.post<EInvoice>(`/e-invoices/${id}/refresh/`);
}

export function cancelEInvoice(id: string, reason: string) {
  return api.post<EInvoice>(`/e-invoices/${id}/cancel/`, { reason });
}

export function fetchEInvoicePdf(id: string) {
  return api.getFile(`/e-invoices/${id}/pdf/`);
}
