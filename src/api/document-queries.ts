/**
 * F3: public, revocable links to a visit's form or a fault's service report,
 * and the public page that opens one.
 */
import { queryOptions } from "@tanstack/react-query";
import type { components } from "@/api/generated";
import { api, buildUrl } from "@/api/client";
import type { Paginated } from "@/api/queries";

type Schemas = components["schemas"];
export type DocumentLink = Schemas["DocumentLinkRead"];
export type PublicDocument = Schemas["PublicDocument"];
export type DocumentRecord = { visit: string } | { fault: string };

export const documentKeys = {
  all: ["document-links"] as const,
  of: (record: DocumentRecord) => ["document-links", record] as const,
  public: (token: string) => ["public-document", token] as const,
};

/** The record's links, newest first; the live one, if any, is the first. */
export function documentLinksQuery(record: DocumentRecord) {
  return queryOptions({
    queryKey: documentKeys.of(record),
    queryFn: ({ signal }) =>
      api.get<Paginated<DocumentLink>>("/document-links/", { query: record, signal }),
  });
}

/** The live link, or a new one. Safe to repeat: the server keeps one live link per record. */
export function shareDocument(record: DocumentRecord, idempotencyKey: string) {
  return api.post<DocumentLink>("/document-links/", record, { idempotencyKey });
}

export function revokeDocumentLink(id: string) {
  return api.post<DocumentLink>(`/document-links/${id}/revoke/`, undefined);
}

export function publicDocumentQuery(token: string) {
  return queryOptions({
    queryKey: documentKeys.public(token),
    queryFn: ({ signal }) =>
      api.get<PublicDocument>(`/public/documents/${token}/`, { signal, anonymous: true }),
    // A 404 is the answer, not a hiccup: the link is gone and stays gone.
    retry: false,
    retryOnMount: false,
  });
}

/** The PDF behind a public link: a plain URL, opened without a session. */
export function publicDocumentPdfUrl(token: string): string {
  return buildUrl(`/public/documents/${token}/document.pdf`);
}

/** The fault's A4 service report. */
export function faultReportPdf(id: string): Promise<Blob> {
  return api.getFile(`/faults/${id}/report.pdf/`);
}

/** F2: a QR as SVG markup, for the printable slip on a phone without Bluetooth. */
export function qrSvg(text: string) {
  return api.post<Schemas["QrSvg"]>("/print/qr/", { text });
}
