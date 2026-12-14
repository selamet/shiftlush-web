import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  assistantKeys,
  assistantSettingsQuery,
  updateAssistantSettings,
} from "@/api/assistant-queries";
import { errorMessage } from "@/api/errors";
import { canSwitchAssistant } from "@/lib/assistant";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * F12: the firm's switch for the assistant, and the month's usage. Turning it
 * on sends questions, and the records the answers are built from, to the
 * model provider, so it asks first.
 */
export function AssistantSettingsSection() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canSwitchAssistant(role);
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const settings = useQuery({ ...assistantSettingsQuery(), enabled: allowed });
  const toggle = useMutation({
    mutationFn: updateAssistantSettings,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: assistantKeys.all });
      toast.success(t("assistant.settings.saved"));
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  if (!allowed || !settings.data) return null;
  const { enabled, configured, monthly_limit: limit, used_this_month: used } = settings.data;

  return (
    <section className="rounded-lg border border-border-subtle bg-card p-5">
      <h2 className="mb-4 text-cardtitle">{t("assistant.settings.title")}</h2>
      <div className="flex flex-col gap-3">
        <p className="text-help text-muted-foreground">{t("assistant.settings.hint")}</p>
        {!configured && (
          <p className="text-help text-warning">{t("assistant.settings.notConfigured")}</p>
        )}
        <label className="flex items-center gap-2.5" htmlFor="assistant-enabled">
          <input
            id="assistant-enabled"
            type="checkbox"
            role="switch"
            aria-checked={enabled}
            checked={enabled}
            disabled={!configured || toggle.isPending}
            onChange={(event) => {
              if (event.currentTarget.checked) setConfirming(true);
              else toggle.mutate(false);
            }}
            className="checkbox"
          />
          <span className="text-body">
            {enabled ? t("assistant.settings.on") : t("assistant.settings.off")}
          </span>
        </label>
        <p className="text-help text-muted-foreground">
          {t("assistant.settings.usage", { used, limit })}
        </p>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t("assistant.settings.enableTitle")}
        body={t("assistant.settings.enableBody")}
        confirmLabel={t("assistant.settings.enableConfirm")}
        onConfirm={() => {
          setConfirming(false);
          toggle.mutate(true);
        }}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}
