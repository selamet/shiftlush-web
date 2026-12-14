import type { Role } from "@/components/layout/nav-config";

/** `document_link` write: who may share a document and revoke its link (F3). */
export function canShareDocuments(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations" || role === "technician";
}
