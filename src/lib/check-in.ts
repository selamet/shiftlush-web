/**
 * F10: one position, taken when a technician records a visit or arrives at a
 * fault. Quiet by design: a refused permission, a timeout or a failed request
 * never gets in the way of the work, which is already recorded.
 */
import { recordCheckIn } from "@/api/checkin-queries";
import { ensureSession } from "@/lib/session";

/** How long the phone may take to find itself. */
const TIMEOUT_MS = 15_000;

export async function checkInQuietly(
  subject: { visit: string } | { fault: string },
  technician: string | null | undefined,
): Promise<void> {
  try {
    if (!technician || typeof navigator === "undefined" || !navigator.geolocation) return;
    // Only the person sent to the lift checks in: the office recording a
    // visit for someone else is not at the building.
    const user = await ensureSession();
    if (!user || user.id !== technician) return;
    const position = await new Promise<GeolocationPosition>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: TIMEOUT_MS,
        maximumAge: 60_000,
      }),
    );
    await recordCheckIn(
      {
        ...subject,
        latitude: position.coords.latitude.toFixed(6),
        longitude: position.coords.longitude.toFixed(6),
        accuracy_m: Math.round(position.coords.accuracy),
      },
      crypto.randomUUID(),
    );
  } catch {
    // Nothing to tell the technician: the work is recorded either way.
  }
}

/** The office reads everyone's check-ins; a technician only checks in. */
export function canReadCheckIns(role: string | null): boolean {
  return role === "owner" || role === "admin" || role === "operations";
}
