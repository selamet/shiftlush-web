import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Bluetooth, Smartphone } from "lucide-react";
import { errorMessage } from "@/api/errors";
import type { PaperWidth } from "@/lib/escpos";
import { canPrintDirectly, choosePrinter, readPrinterSettings, savePrinterSettings } from "@/lib/printer";
import { testSlip } from "@/lib/slip-documents";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { PrintSlipButton } from "@/components/printing/PrintSlipButton";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";

/**
 * This phone's pocket printer (F2): the roll width, which printer, and a test
 * page. Kept in this browser, not on the account: a technician's printer is
 * the one in their bag, not the one on a colleague's phone.
 */
export function PrinterSettingsScreen() {
  const { t } = useTranslation();
  const { companyName } = useSession();
  const [settings, setSettings] = useState(readPrinterSettings);
  const direct = canPrintDirectly();

  function setWidth(value: string) {
    const next = { ...settings, width: (value === "80" ? 80 : 58) as PaperWidth };
    savePrinterSettings(next);
    setSettings(next);
  }

  async function pick() {
    try {
      const name = await choosePrinter();
      setSettings(readPrinterSettings());
      toast.success(t("printing.chosen", { name: name || t("printing.unnamed") }));
    } catch (error) {
      if (error instanceof Error && error.name === "NotFoundError") return;
      toast.error(errorMessage(error, t));
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-title">{t("printing.settingsTitle")}</h1>
        <p className="text-body text-muted-foreground">{t("printing.settingsHint")}</p>
      </div>

      {direct ? (
        <Alert tone="info" title={t("printing.directTitle")}>
          <p className="flex items-center gap-2">
            <Bluetooth className="size-4" aria-hidden="true" />
            {settings.name ? t("printing.current", { name: settings.name }) : t("printing.noneChosen")}
          </p>
        </Alert>
      ) : (
        <Alert tone="info" title={t("printing.pageTitle")}>
          <p className="flex items-center gap-2">
            <Smartphone className="size-4" aria-hidden="true" />
            {t("printing.pageHint")}
          </p>
        </Alert>
      )}

      <Segmented
        name="paper_width"
        label={t("printing.width")}
        options={[
          { value: "58", label: t("printing.width58") },
          { value: "80", label: t("printing.width80") },
        ]}
        value={String(settings.width)}
        onChange={setWidth}
      />

      <div className="flex flex-wrap gap-2">
        {direct && (
          <Button variant="secondary" onClick={pick}>
            <Bluetooth aria-hidden="true" />
            {settings.name ? t("printing.change") : t("printing.choose")}
          </Button>
        )}
        <PrintSlipButton
          label={t("printing.test")}
          build={async () => testSlip({ t, companyName: companyName ?? "" }, window.location.origin)}
        />
      </div>
    </div>
  );
}
