import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { FileDown } from "lucide-react";
import { errorMessage, supportReference } from "@/api/errors";
import { fetchPortalEInvoicePdf, portalEInvoicesQuery, type PortalEInvoice } from "@/api/portal-queries";
import { toDisplay } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { Button } from "@/components/ui/button";

/**
 * F9: the customer's e-invoices, as the integrator issued them. Only the sent
 * and accepted ones; a cancelled invoice is not the customer's to keep.
 */
export function PortalInvoicesScreen() {
  const { t } = useTranslation();
  const invoices = useQuery(portalEInvoicesQuery());
  const [failure, setFailure] = useState("");

  async function open(invoice: PortalEInvoice) {
    setFailure("");
    try {
      const blob = await fetchPortalEInvoicePdf(invoice.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${invoice.number}.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setFailure(errorMessage(error, t));
    }
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-title">{t("portal.invoices.title")}</h1>
        <p className="text-help text-muted-foreground">{t("portal.invoices.intro")}</p>
      </div>

      {failure && <p className="text-help text-destructive">{failure}</p>}

      {invoices.isPending ? (
        <TableSkeleton columns={1} rows={3} />
      ) : invoices.isError ? (
        <ListError
          message={errorMessage(invoices.error, t)}
          reference={supportReference(invoices.error)}
          onRetry={() => void invoices.refetch()}
        />
      ) : invoices.data.results.length === 0 ? (
        <p className="text-help text-subtle">{t("portal.invoices.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {invoices.data.results.map((invoice) => (
            <li
              key={invoice.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-card p-3"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-cell font-medium">
                  <span className="font-mono">{invoice.number}</span> · {t(`einvoice.kinds.${invoice.kind}`)}
                </span>
                <span className="tnum text-help text-muted-foreground">
                  {toDisplay(invoice.invoice_date)} · {toDisplay(invoice.period_start)} – {toDisplay(invoice.period_end)}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="tnum text-cell font-medium">{formatMoney(invoice.total, invoice.currency)}</span>
                <Button size="sm" variant="secondary" onClick={() => void open(invoice)}>
                  <FileDown />
                  {t("portal.invoices.download")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
