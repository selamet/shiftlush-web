import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Link2, Link2Off, MessageCircle } from "lucide-react";
import { errorMessage } from "@/api/errors";
import {
  documentKeys,
  documentLinksQuery,
  revokeDocumentLink,
  shareDocument,
  type DocumentRecord,
} from "@/api/document-queries";
import { canShareDocuments } from "@/lib/documents";
import { formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * "Share link" on a visit or a fault (F3): a public, read-only link the
 * building can open without an account, until it expires or is revoked.
 *
 * One live link per record, so pressing it twice hands back the same link.
 * Revoking stops it at once; sharing again makes a new one.
 */
export function DocumentShareCard({ record }: { record: DocumentRecord }) {
  const { t } = useTranslation();
  const { role } = useSession();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const allowed = canShareDocuments(role);
  const links = useQuery({ ...documentLinksQuery(record), enabled: allowed });
  const live = links.data?.results.find((link) => link.is_live) ?? null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: documentKeys.of(record) });
  const share = useMutation({
    mutationFn: () => shareDocument(record, crypto.randomUUID()),
    onSuccess: refresh,
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeDocumentLink(id),
    onSuccess: () => {
      toast.success(t("documents.revoked"));
      return refresh();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  if (!allowed) return null;

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The link is on screen to select by hand.
    }
  }

  if (!live) {
    return (
      <Button
        size="sm"
        variant="secondary"
        className="self-start"
        disabled={share.isPending || links.isPending}
        onClick={() => share.mutate()}
      >
        <Link2 aria-hidden="true" />
        {t("documents.share")}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border-subtle bg-card p-3">
      <span className="text-help text-muted-foreground">
        {t("documents.liveUntil", { date: formatDate(live.expires_at) })}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-help">{live.url}</code>
        <Button size="sm" variant="secondary" onClick={() => copy(live.url)}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? t("documents.copied") : t("documents.copy")}
        </Button>
        {/* F7: click-to-chat. WhatsApp opens with the link written; the user picks the chat. */}
        <a
          className={buttonVariants({ size: "sm", variant: "secondary" })}
          href={`https://wa.me/?text=${encodeURIComponent(t("messaging.whatsappText", { url: live.url }))}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle aria-hidden="true" />
          {t("messaging.whatsapp")}
        </a>
        <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => setConfirming(true)}>
          <Link2Off aria-hidden="true" />
          {t("documents.revoke")}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t("documents.revokeTitle")}
        body={t("documents.revokeBody")}
        confirmLabel={t("documents.revoke")}
        onConfirm={() => {
          revoke.mutate(live.id);
          setConfirming(false);
        }}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
