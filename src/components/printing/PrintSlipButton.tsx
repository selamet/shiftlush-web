import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Printer } from "lucide-react";
import { errorMessage } from "@/api/errors";
import { openPrintWindow, printSlip } from "@/lib/print-slip";
import type { Slip } from "@/lib/slip";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";

/** Why a print did not happen, in words a technician can act on. */
function failure(error: unknown, t: ReturnType<typeof useTranslation>["t"]): string {
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : "";
  // The person closed the printer picker: not a failure worth a red toast.
  if (name === "NotFoundError") return "";
  if (message === "popup-blocked") return t("printing.popupBlocked");
  if (message === "printer-not-writable" || name === "NetworkError") return t("printing.printerFailed");
  return errorMessage(error, t);
}

/** The print-slip button: builds the slip when pressed, so its data is the latest (F2). */
export function PrintSlipButton({ build, label }: { build: () => Promise<Slip>; label?: string }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  async function print() {
    setBusy(true);
    const page = openPrintWindow(t("printing.preparing"));
    try {
      const how = await printSlip(await build(), page);
      if (how === "printer") toast.success(t("printing.sent"));
    } catch (error) {
      page?.close();
      const message = failure(error, t);
      if (message) toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button size="sm" variant="secondary" className="self-start" disabled={busy} onClick={print}>
      <Printer aria-hidden="true" />
      {label ?? t("printing.print")}
    </Button>
  );
}
