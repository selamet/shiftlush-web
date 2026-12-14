import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings } from "lucide-react";
import { errorMessage } from "@/api/errors";
import { einvoiceKeys, einvoiceSettingsQuery, saveEInvoiceSettings } from "@/api/einvoice-queries";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";

/**
 * F9: the firm's e-invoice integrator account. The firm brings its own
 * contract; until an integrator is connected, sending is refused.
 */
export function EInvoiceSettingsButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Settings aria-hidden="true" />
        {t("einvoice.settings.title")}
      </Button>
      {open && <SettingsModal onClose={() => setOpen(false)} />}
    </>
  );
}

function SettingsModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const settings = useQuery(einvoiceSettingsQuery());
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const password = String(form.get("password") ?? "");
      return saveEInvoiceSettings({
        username: String(form.get("username") ?? "").trim(),
        sender_alias: String(form.get("sender_alias") ?? "").trim(),
        ...(password ? { password } : {}),
      });
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(einvoiceKeys.settings, saved);
      toast.success(t("einvoice.settings.saved"));
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  const data = settings.data;
  return (
    <Modal open onClose={onClose} label={t("einvoice.settings.title")} className="max-w-lg">
      {!data ? (
        <p className="text-help text-muted-foreground">{t("common.loading")}</p>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(new FormData(event.currentTarget));
          }}
        >
          <h2 className="text-cardtitle">{t("einvoice.settings.title")}</h2>
          <p className="text-help text-muted-foreground">
            {data.connected ? t("einvoice.settings.connected") : t("einvoice.settings.notConnected")}
          </p>
          <Field label={t("einvoice.settings.username")} htmlFor="einvoice-username">
            <Input id="einvoice-username" name="username" autoComplete="off" defaultValue={data.username} />
          </Field>
          <Field
            label={t("einvoice.settings.password")}
            htmlFor="einvoice-password"
            hint={data.has_password ? t("einvoice.settings.passwordKept") : undefined}
          >
            <Input id="einvoice-password" name="password" type="password" autoComplete="new-password" />
          </Field>
          <Field
            label={t("einvoice.settings.senderAlias")}
            htmlFor="einvoice-alias"
            hint={t("einvoice.settings.senderAliasHint")}
          >
            <Input id="einvoice-alias" name="sender_alias" defaultValue={data.sender_alias} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? t("common.saving") : t("common.save")}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
