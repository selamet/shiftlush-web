import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileUp, TriangleAlert } from "lucide-react";
import { errorMessage } from "@/api/errors";
import {
  downloadTemplate,
  IMPORT_KINDS,
  sendImport,
  type ImportKind,
  type ImportResult,
} from "@/api/import-queries";
import { canAdminLedger } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { Role } from "@/components/layout/nav-config";

/** Who may bring which kind in: the records for the office, balances for the ledger. */
export function importKindsFor(role: Role | null): ImportKind[] {
  const office = role === "owner" || role === "admin" || role === "operations";
  return IMPORT_KINDS.filter((kind) =>
    kind === "openings" ? canAdminLedger(role) : office,
  );
}

/**
 * Bringing records in from Excel (F13): download the template, fill it in,
 * preview, then save. Nothing is kept until every row is right, and then
 * every row is kept at once.
 */
export function ImportSettings() {
  const { t } = useTranslation();
  const { role } = useSession();
  const queryClient = useQueryClient();
  const kinds = importKindsFor(role);
  const [kind, setKind] = useState<ImportKind>(kinds[0] ?? "customers");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const input = useRef<HTMLInputElement>(null);

  const reset = () => {
    setResult(null);
    setKey(crypto.randomUUID());
  };
  const preview = useMutation({
    mutationFn: () => sendImport(kind, file as File, false),
    onSuccess: setResult,
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  const commit = useMutation({
    mutationFn: () => sendImport(kind, file as File, true, key),
    onSuccess: async (answer) => {
      setResult(answer);
      if (answer.committed) {
        toast.success(t("import.saved", { count: answer.total }));
        await queryClient.invalidateQueries();
        setFile(null);
        if (input.current) input.current.value = "";
        setKey(crypto.randomUUID());
      }
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  if (kinds.length === 0)
    return (
      <p className="text-help text-muted-foreground">
        {t("import.notAllowed")}
      </p>
    );

  const ready =
    result &&
    !result.problem &&
    result.invalid === 0 &&
    !result.committed &&
    result.total > 0;
  return (
    <section className="flex max-w-4xl flex-col gap-4">
      <p className="text-help text-muted-foreground">{t("import.intro")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("import.kind")} htmlFor="import-kind" className="w-64">
          <SearchableSelect
            id="import-kind"
            value={kind}
            onChange={(value) => {
              setKind(value as ImportKind);
              reset();
            }}
            options={kinds.map((value) => ({
              value,
              label: t(`import.kinds.${value}`),
            }))}
          />
        </Field>
        <Button
          variant="secondary"
          onClick={() =>
            downloadTemplate(kind, `shiftlush-${kind}.xlsx`).catch(
              (error: unknown) => toast.error(errorMessage(error, t)),
            )
          }
        >
          <Download aria-hidden="true" />
          {t("import.template")}
        </Button>
      </div>
      <Field
        label={t("import.file")}
        htmlFor="import-file"
        hint={t("import.fileHint")}
      >
        <input
          ref={input}
          id="import-file"
          type="file"
          accept=".xlsx,.csv"
          className="text-body"
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            reset();
          }}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={!file || preview.isPending}
          onClick={() => preview.mutate()}
        >
          <FileUp aria-hidden="true" />
          {preview.isPending ? t("import.checking") : t("import.preview")}
        </Button>
        <Button
          disabled={!ready || commit.isPending}
          onClick={() => commit.mutate()}
        >
          {commit.isPending
            ? t("common.saving")
            : t("import.commit", { count: result?.total ?? 0 })}
        </Button>
      </div>
      {result && <ImportOutcome result={result} />}
    </section>
  );
}

function ImportOutcome({ result }: { result: ImportResult }) {
  const { t } = useTranslation();
  if (result.problem) {
    return (
      <p
        role="alert"
        className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-body text-destructive"
      >
        <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
        {result.problem}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className="flex items-center gap-2 text-body">
        {result.invalid === 0 ? (
          <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
        ) : (
          <TriangleAlert className="size-4 text-warning" aria-hidden="true" />
        )}
        {result.committed
          ? t("import.committed", { count: result.total })
          : result.invalid === 0
            ? t("import.allValid", { count: result.total })
            : t("import.someInvalid", {
                invalid: result.invalid,
                total: result.total,
              })}
      </p>
      <div className="max-h-[28rem] overflow-auto rounded-lg border border-border-subtle bg-card">
        <table className="w-full text-cell">
          <thead className="sticky top-0 bg-card text-left text-help text-muted-foreground">
            <tr>
              <th className="p-2">{t("import.row")}</th>
              {result.columns.map((column) => (
                <th key={column} className="p-2">
                  {column}
                </th>
              ))}
              <th className="p-2">{t("import.errors")}</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row) => (
              <tr
                key={row.row}
                className={
                  row.errors.length > 0
                    ? "border-t border-border-subtle bg-destructive/5"
                    : "border-t border-border-subtle"
                }
              >
                <td className="tnum p-2 text-muted-foreground">{row.row}</td>
                {result.columns.map((column) => (
                  <td key={column} className="p-2">
                    {row.values[column]}
                  </td>
                ))}
                <td className="p-2 text-destructive">
                  {row.errors
                    .map((error) =>
                      error.column
                        ? `${error.column}: ${error.message}`
                        : error.message,
                    )
                    .join(" ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
