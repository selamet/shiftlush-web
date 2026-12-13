import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw, X } from "lucide-react";
import { applyUpdate, startUpdateWatch, useUpdateReady } from "@/lib/app-update";
import { Button } from "@/components/ui/button";

/**
 * "A new version is ready", for as long as it is.
 *
 * Standing rather than a toast: it is a condition, not the result of something
 * just done, and one that fades is one nobody acts on. It can be put off —
 * until the next load of the page — because the person may be in the middle of
 * a form, and a reload would cost them what they have typed.
 */
export function UpdatePrompt() {
  const { t } = useTranslation();
  const ready = useUpdateReady();
  const [putOff, setPutOff] = useState(false);
  const [switching, setSwitching] = useState(false);

  useEffect(() => startUpdateWatch(), []);

  if (!ready || putOff) return null;

  return (
    <div
      role="status"
      // Above the page and its sticky save bar, below a dialog. Bottom left on
      // a desk, where nothing else lives; full width over the bar on a phone.
      className="fixed inset-x-3 bottom-20 z-40 flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-md md:inset-x-auto md:bottom-4 md:left-4 md:max-w-sm"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-label">{t("update.title")}</p>
        <p className="text-help text-muted-foreground">{t("update.body")}</p>
      </div>
      <Button
        type="button"
        size="sm"
        disabled={switching}
        onClick={() => {
          setSwitching(true);
          applyUpdate();
        }}
      >
        <RefreshCw className={switching ? "animate-spin" : undefined} />
        {t("update.apply")}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        aria-label={t("update.later")}
        onClick={() => setPutOff(true)}
      >
        <X />
      </Button>
    </div>
  );
}
