/**
 * The rules of the form editor that are worth testing without a screen.
 */

/**
 * The order of a period's rows after one of them is moved.
 *
 * Works on the live rows only — the ones the editor shows — because that is
 * the list the server expects back: all of them, each once, nothing archived.
 * A move that goes nowhere answers null, so the caller sends no request.
 */
export function reorderIds(
  items: readonly { id: string }[],
  fromIndex: number,
  toIndex: number,
): string[] | null {
  if (fromIndex === toIndex) return null;
  if (fromIndex < 0 || fromIndex >= items.length) return null;
  if (toIndex < 0 || toIndex >= items.length) return null;
  const ids = items.map((item) => item.id);
  const [moved] = ids.splice(fromIndex, 1);
  if (moved === undefined) return null;
  ids.splice(toIndex, 0, moved);
  return ids;
}

/** Who may change the firm's form. Everyone who records a visit may read it. */
export function canEditChecklistTemplate(role: string | null): boolean {
  return role === "owner" || role === "admin";
}

/** A period's length as typed: whole months, one to sixty, or null. */
export function parseMonths(text: string): number | null {
  if (!/^\d{1,2}$/.test(text.trim())) return null;
  const months = Number(text.trim());
  return months >= 1 && months <= 60 ? months : null;
}
