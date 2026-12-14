/**
 * Who may do what with stock (F4), mirroring the API's `stock` and
 * `part_usage` resources. The server enforces it; this decides what is offered.
 */
import type { Role } from "@/components/layout/nav-config";

/** `stock` read: everyone; a technician sees what is in their van. */
export function canReadStock(role: Role | null): boolean {
  return role !== null;
}

/** `stock` write: the office, and the accountant who books purchases. */
export function canWriteStock(role: Role | null): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "operations" ||
    role === "accountant"
  );
}

/** `part_usage` write: the field and the office. */
export function canUseParts(role: Role | null): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "operations" ||
    role === "technician"
  );
}

/** A quantity as people write it: no trailing ",00" on whole numbers. */
export function formatQuantity(value: string | number): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  return number.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}

/** A typed decimal ("2,5") as the API wants it ("2.5"); "" when it is not one. */
export function parseQuantity(text: string): string {
  const cleaned = text.trim().replace(/\s/g, "").replace(",", ".");
  return /^-?\d+(\.\d{1,2})?$/.test(cleaned) ? cleaned : "";
}
