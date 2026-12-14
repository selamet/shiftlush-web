import { useTranslation } from "react-i18next";
import { useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FileText, Phone, Star } from "lucide-react";
import { ApiError } from "@/api/client";
import { publicDocumentPdfUrl, publicDocumentQuery } from "@/api/document-queries";
import { formatDate } from "@/lib/format";
import { buttonVariants } from "@/components/ui/button";

/**
 * A shared document, opened from a link without an account (F3).
 *
 * The building manager sees who did the work, when, what was done, and the
 * PDF. A link that was revoked, has expired or never existed reads the same:
 * "no longer available, ask the firm" — the page tells a stranger nothing.
 */
export function PublicDocumentScreen() {
  const { t } = useTranslation();
  const { token } = useParams({ strict: false }) as { token?: string };
  const document = useQuery(publicDocumentQuery(token ?? ""));

  if (document.isPending) {
    return (
      <Frame>
        <p role="status" className="text-body text-muted-foreground">
          {t("documents.public.loading")}
        </p>
      </Frame>
    );
  }
  if (document.isError) {
    const gone = document.error instanceof ApiError && document.error.status === 404;
    return (
      <Frame>
        <h1 className="text-title">{gone ? t("documents.public.gone") : t("documents.public.failed")}</h1>
        <p className="text-body text-muted-foreground">
          {gone ? t("documents.public.goneHint") : t("documents.public.failedHint")}
        </p>
      </Frame>
    );
  }

  const doc = document.data;
  const isVisit = doc.kind === "visit";
  const facts: [string, string][] = [
    [t("documents.public.customer"), doc.customer_name],
    [t("documents.public.building"), doc.building_name],
    [t("documents.public.elevator"), doc.elevator_name],
    [t("documents.public.date"), formatDate(doc.date)],
    [t("documents.public.technician"), doc.technician_name || "—"],
  ];
  if (!isVisit) facts.unshift([t("documents.public.reference"), doc.reference]);

  return (
    <Frame>
      <div className="flex flex-col gap-1">
        <span className="text-help text-muted-foreground">{doc.company_name}</span>
        <h1 className="text-title">
          {isVisit ? t("documents.public.visitTitle") : t("documents.public.faultTitle")}
        </h1>
      </div>
      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border-subtle bg-border-subtle sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col gap-0.5 bg-card p-3 sm:[&:last-child:nth-child(odd)]:col-span-2"
          >
            <dt className="text-help text-muted-foreground">{label}</dt>
            <dd className="text-body">{value}</dd>
          </div>
        ))}
      </dl>
      {doc.summary && (
        <section className="flex flex-col gap-1">
          <h2 className="text-label">
            {isVisit ? t("documents.public.notes") : t("documents.public.resolution")}
          </h2>
          <p className="whitespace-pre-wrap text-body">{doc.summary}</p>
        </section>
      )}
      {doc.rating !== null && (
        <p className="flex items-center gap-1 text-body" aria-label={t("documents.public.rating", { rating: doc.rating })}>
          {Array.from({ length: 5 }, (_, index) => (
            <Star
              key={index}
              aria-hidden="true"
              className={index < (doc.rating ?? 0) ? "size-4 fill-primary text-primary" : "size-4 text-muted-foreground"}
            />
          ))}
        </p>
      )}
      <a
        href={publicDocumentPdfUrl(token ?? "")}
        target="_blank"
        rel="noreferrer"
        className={`${buttonVariants({ variant: "primary" })} self-start`}
      >
        <FileText aria-hidden="true" />
        {t("documents.public.openPdf")}
      </a>
      {doc.company_phone && (
        <a href={`tel:${doc.company_phone}`} className="flex items-center gap-2 text-body text-primary hover:underline">
          <Phone className="size-4" aria-hidden="true" />
          {doc.company_phone}
        </a>
      )}
      <p className="text-help text-muted-foreground">
        {t("documents.public.until", { date: formatDate(doc.expires_at) })}
      </p>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-8">{children}</main>
    </div>
  );
}
