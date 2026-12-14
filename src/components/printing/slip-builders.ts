/**
 * F2: gathering what a slip prints, at the moment it is printed.
 *
 * The document link (F3) is made on the way — a printed slip without one
 * would point the building at nothing — and only by whoever may share.
 */
import type { TFunction } from "i18next";
import { shareDocument, type DocumentRecord } from "@/api/document-queries";
import { fieldCollectionsQuery, type FieldCollection } from "@/api/ledger-queries";
import type { Fault, MaintenanceVisit } from "@/api/queries";
import type { QueryClient } from "@tanstack/react-query";
import type { Role } from "@/components/layout/nav-config";
import { canShareDocuments } from "@/lib/documents";
import { canCollectInField } from "@/lib/ledger";
import { faultSlip, visitSlip } from "@/lib/slip-documents";
import type { Slip } from "@/lib/slip";

interface Who {
  t: TFunction;
  client: QueryClient;
  role: Role | null;
  companyName: string | null;
}

async function linkFor(role: Role | null, record: DocumentRecord): Promise<string | null> {
  if (!canShareDocuments(role)) return null;
  try {
    return (await shareDocument(record, crypto.randomUUID())).url;
  } catch {
    // The slip still prints; it just carries no link.
    return null;
  }
}

async function collectedOn(who: Who, record: DocumentRecord): Promise<FieldCollection[]> {
  if (!canCollectInField(who.role)) return [];
  try {
    return (await who.client.fetchQuery({ ...fieldCollectionsQuery(record), staleTime: 0 })).results;
  } catch {
    return [];
  }
}

export async function buildVisitSlip(who: Who, visit: MaintenanceVisit): Promise<Slip> {
  const record = { visit: visit.id };
  const [url, collections] = await Promise.all([linkFor(who.role, record), collectedOn(who, record)]);
  return visitSlip({ t: who.t, companyName: who.companyName ?? "" }, visit, collections, url);
}

export async function buildFaultSlip(who: Who, fault: Fault): Promise<Slip> {
  const record = { fault: fault.id };
  const [url, collections] = await Promise.all([linkFor(who.role, record), collectedOn(who, record)]);
  return faultSlip({ t: who.t, companyName: who.companyName ?? "" }, fault, collections, url);
}
