import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Send } from "lucide-react";
import { errorMessage } from "@/api/errors";
import {
  cancelEInvoice,
  einvoiceForDraftQuery,
  einvoiceKeys,
  einvoiceSettingsQuery,
  fetchEInvoicePdf,
  refreshEInvoice,
  sendEInvoice,
} from "@/api/einvoice-queries";
import type { InvoiceDraft } from "@/api/queries";
import { formatDate } from "@/lib/format";
import { toast } from "@/lib/toast";
import { FileOffer } from "@/components/billing/FileOffer";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";

/**
 * F9 on an invoice draft: send it through the firm's integrator, which gives
 * the number and issues it; afterwards, the e-invoice's status, PDF and, for
 * an e-Arsiv within its window, cancellation.
 */
export function EInvoicePanel({ draft, blocked }: { draft: InvoiceDraft; blocked: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const settings = useQuery(einvoiceSettingsQuery());
  const sent = useQuery({ ...einvoiceForDraftQuery(draft.id), enabled: draft.status !== "draft" });
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const settle = async () => {
    await queryClient.invalidateQueries({ queryKey: einvoiceKeys.all });
    await queryClient.invalidateQueries({ queryKey: ["invoice-drafts"] });
    await queryClient.invalidateQueries();
  };
  const send = useMutation({
    mutationFn: () => sendEInvoice(draft.id, key),
    onSuccess: async (result) => {
      toast.success(t("einvoice.sent", { number: result.number }));
      await settle();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  const refresh = useMutation({
    mutationFn: (id: string) => refreshEInvoice(id),
    onSuccess: settle,
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  if (draft.status === "draft") {
    if (!settings.data?.connected) {
      return <p className="text-help text-muted-foreground">{t("einvoice.notConnected")}</p>;
    }
    return (
      <>
        <Button size="lg" disabled={blocked || send.isPending} onClick={() => setConfirming(true)}>
          <Send aria-hidden="true" />
          {t("einvoice.send")}
        </Button>
        <ConfirmDialog
          open={confirming}
          title={t("einvoice.sendTitle")}
          body={t("einvoice.sendBody")}
          confirmLabel={t("einvoice.send")}
          onConfirm={() => {
            setConfirming(false);
            send.mutate();
          }}
          onCancel={() => setConfirming(false)}
        />
      </>
    );
  }

  const einvoice = sent.data;
  if (!einvoice) return null;
  const cancellable =
    einvoice.kind === "e_arsiv" && (einvoice.status === "sent" || einvoice.status === "accepted");
  return (
    <section className="flex w-full flex-col gap-2 rounded-lg border border-border-subtle bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body">
          {t(`einvoice.kinds.${einvoice.kind}`)} · <span className="font-mono">{einvoice.number}</span> ·{" "}
          {t(`einvoice.status.${einvoice.status}`)}
        </span>
        <span className="text-help text-muted-foreground">{formatDate(einvoice.sent_at)}</span>
      </div>
      {einvoice.message && <p className="text-help text-destructive">{einvoice.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={refresh.isPending} onClick={() => refresh.mutate(einvoice.id)}>
          <RefreshCw aria-hidden="true" />
          {t("einvoice.refresh")}
        </Button>
        {einvoice.status !== "cancelled" && (
          <FileOffer
            label={t("einvoice.pdf")}
            filename={`${einvoice.number}.pdf`}
            fetchFile={() => fetchEInvoicePdf(einvoice.id)}
            canOpen
          />
        )}
        {cancellable && (
          <Button size="sm" variant="ghost" onClick={() => setCancelling(true)}>
            {t("einvoice.cancel")}
          </Button>
        )}
      </div>
      {cancelling && <CancelEInvoice id={einvoice.id} onClose={() => setCancelling(false)} onDone={settle} />}
    </section>
  );
}

function CancelEInvoice({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => Promise<void> }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const cancel = useMutation({
    mutationFn: () => cancelEInvoice(id, reason.trim()),
    onSuccess: async () => {
      toast.success(t("einvoice.cancelled"));
      await onDone();
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  return (
    <Modal open onClose={onClose} label={t("einvoice.cancelTitle")} className="max-w-md">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim()) cancel.mutate();
        }}
      >
        <h2 className="text-cardtitle">{t("einvoice.cancelTitle")}</h2>
        <p className="text-help text-muted-foreground">{t("einvoice.cancelBody")}</p>
        <Field label={t("einvoice.cancelReason")} htmlFor="einvoice-cancel-reason" required>
          <Input value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} required />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="destructive" disabled={!reason.trim() || cancel.isPending}>
            {t("einvoice.cancel")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
