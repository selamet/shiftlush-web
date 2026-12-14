import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { errorMessage, supportReference } from "@/api/errors";
import { cashAccountsQuery, ledgerAccountsQuery, ledgerKeys } from "@/api/ledger-queries";
import {
  createNote,
  moveNote,
  NOTE_MOVES,
  notesQuery,
  noteKeys,
  OPEN_NOTE_STATUSES,
  type Note,
  type NoteStatus,
} from "@/api/notes-queries";
import { todayIso } from "@/lib/date";
import { formatDate, formatMoney } from "@/lib/format";
import { canReadLedger } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Segmented } from "@/components/ui/segmented";

type Side = "received" | "given";
type Show = "open" | "closed";

/** Days until a due date, counted from today in the browser's calendar. */
function daysUntil(iso: string): number {
  const start = new Date(`${todayIso()}T00:00:00`);
  const end = new Date(`${iso}T00:00:00`);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

/**
 * Cheques and promissory notes (F6): received from customers and given to
 * suppliers, by due date, and every step after.
 */
export function NotesScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canReadLedger(role);
  const [side, setSide] = useState<Side>("received");
  const [show, setShow] = useState<Show>("open");
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<Note | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const notes = useQuery({
    ...notesQuery({ side, open: show === "open" ? "true" : "false" }),
    enabled: allowed,
  });

  if (!allowed) return <PlanRestricted titleKey="notes.restricted" />;

  const rows = notes.data?.results ?? [];
  const total = rows.reduce((sum, row) => sum + Number(row.amount), 0);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title">{t("notes.title")}</h1>
          <p className="text-help text-muted-foreground">{t("notes.intro")}</p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          {t("notes.add")}
        </Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <Segmented
          name="notes-side"
          label={t("notes.side")}
          labelHidden
          layout="inline"
          options={[
            { value: "received", label: t("notes.sides.received") },
            { value: "given", label: t("notes.sides.given") },
          ]}
          value={side}
          onChange={setSide}
        />
        <Segmented
          name="notes-show"
          label={t("notes.show")}
          labelHidden
          layout="inline"
          options={[
            { value: "open", label: t("notes.open") },
            { value: "closed", label: t("notes.closed") },
          ]}
          value={show}
          onChange={setShow}
        />
      </div>

      {notes.isPending ? (
        <TableSkeleton columns={5} rows={4} />
      ) : notes.isError ? (
        <ListError
          message={errorMessage(notes.error, t)}
          reference={supportReference(notes.error)}
          onRetry={() => void notes.refetch()}
        />
      ) : rows.length === 0 ? (
        <p className="text-help text-subtle">{t("notes.empty")}</p>
      ) : (
        <>
          {show === "open" && (
            <p className="text-help text-muted-foreground">
              {t("notes.total", { count: rows.length, amount: formatMoney(String(total)) })}
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {rows.map((row) => {
              const days = daysUntil(row.due_date);
              const open = OPEN_NOTE_STATUSES.includes(row.status);
              const moves = NOTE_MOVES[row.status] ?? [];
              return (
                <li key={row.id} className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-card p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <button
                      type="button"
                      className="focus-ring flex flex-col items-start text-left"
                      aria-expanded={opened === row.id}
                      onClick={() => setOpened(opened === row.id ? null : row.id)}
                    >
                      <span className="text-body font-medium">
                        {row.party_name} · {t(`notes.kinds.${row.kind}`)} {row.number}
                      </span>
                      <span className="text-help text-muted-foreground">
                        {[row.bank, row.drawer].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                    <div className="flex flex-col items-end gap-0.5">
                      <span className="text-body font-medium tabular-nums">
                        {formatMoney(row.amount, row.currency)}
                      </span>
                      <span
                        className={
                          open && days < 0
                            ? "text-help text-destructive"
                            : open && days <= 3
                              ? "text-help text-warning"
                              : "text-help text-muted-foreground"
                        }
                      >
                        {t("notes.due", { date: formatDate(row.due_date) })}
                        {open && (days < 0 ? ` · ${t("notes.overdue")}` : days <= 3 ? ` · ${t("notes.dueSoon")}` : "")}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-help">
                      {t(`notes.status.${row.status}`)}
                      {row.endorsed_to_name && ` → ${row.endorsed_to_name}`}
                      {row.settled_through_name && ` → ${row.settled_through_name}`}
                    </span>
                    {moves.length > 0 && (
                      <Button size="sm" variant="secondary" onClick={() => setMoving(row)}>
                        {t("notes.move")}
                      </Button>
                    )}
                  </div>
                  {opened === row.id && (
                    <ol className="flex flex-col gap-1 border-t border-border-subtle pt-2">
                      {row.events.map((event) => (
                        <li key={event.id} className="text-help text-muted-foreground">
                          {formatDate(event.date)} · {t(`notes.status.${event.status}`)}
                          {event.by_name && ` · ${event.by_name}`}
                          {event.comment && ` · ${event.comment}`}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {adding && <AddNote side={side} onClose={() => setAdding(false)} />}
      {moving && <MoveNote note={moving} onClose={() => setMoving(null)} />}
    </div>
  );
}

function useNoteWrite<T>(run: () => Promise<T>, onClose: () => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: noteKeys.all }),
        queryClient.invalidateQueries({ queryKey: ledgerKeys.all }),
      ]);
      toast.success(t("notes.saved"));
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
}

function AddNote({ side: initial, onClose }: { side: Side; onClose: () => void }) {
  const { t } = useTranslation();
  const [side, setSide] = useState<Side>(initial);
  const [kind, setKind] = useState<"cheque" | "promissory">("cheque");
  const [account, setAccount] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const accounts = useQuery(
    ledgerAccountsQuery({ kind: side === "received" ? "customer" : "supplier", is_active: "true", page_size: 100 }),
  );
  const submit = useMutationForm(side, kind, account, key, onClose);

  return (
    <Modal open onClose={onClose} label={t("notes.add")} className="max-w-xl">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (account) submit.mutate(new FormData(event.currentTarget));
        }}
      >
        <h2 className="text-cardtitle">{t("notes.add")}</h2>
        <Segmented
          name="note-side"
          label={t("notes.side")}
          layout="inline"
          options={[
            { value: "received", label: t("notes.sides.received") },
            { value: "given", label: t("notes.sides.given") },
          ]}
          value={side}
          onChange={(value) => {
            setSide(value);
            setAccount("");
          }}
        />
        <Segmented
          name="note-kind"
          label={t("notes.kind")}
          layout="inline"
          options={[
            { value: "cheque", label: t("notes.kinds.cheque") },
            { value: "promissory", label: t("notes.kinds.promissory") },
          ]}
          value={kind}
          onChange={setKind}
        />
        <Field
          label={side === "received" ? t("notes.fields.customer") : t("notes.fields.supplier")}
          htmlFor="note-account"
          required
        >
          <SearchableSelect
            id="note-account"
            value={account}
            onChange={setAccount}
            required
            options={(accounts.data?.results ?? []).map((one) => ({ value: one.id, label: one.name }))}
          />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("notes.fields.number")} htmlFor="note-number" required>
            <Input name="number" maxLength={40} required />
          </Field>
          <Field label={t("notes.fields.amount")} htmlFor="note-amount" required>
            <Input name="amount" inputMode="decimal" required />
          </Field>
          <Field label={t("notes.fields.date")} htmlFor="note-date" required>
            <Input name="date" type="date" defaultValue={todayIso()} max={todayIso()} required />
          </Field>
          <Field label={t("notes.fields.dueDate")} htmlFor="note-due" required>
            <Input name="due_date" type="date" required />
          </Field>
          {kind === "cheque" && (
            <>
              <Field label={t("notes.fields.bank")} htmlFor="note-bank">
                <Input name="bank" maxLength={100} />
              </Field>
              <Field label={t("notes.fields.branch")} htmlFor="note-branch">
                <Input name="branch" maxLength={100} />
              </Field>
            </>
          )}
          <Field label={t("notes.fields.drawer")} htmlFor="note-drawer" hint={t("notes.fields.drawerHint")}>
            <Input name="drawer" maxLength={200} />
          </Field>
        </div>
        <Field label={t("notes.fields.note")} htmlFor="note-note">
          <Textarea name="note" rows={2} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={!account || submit.isPending}>
            {submit.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function useMutationForm(side: Side, kind: "cheque" | "promissory", account: string, key: string, onClose: () => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => {
      const text = (name: string) => String(form.get(name) ?? "").trim();
      return createNote(
        {
          side,
          kind,
          account,
          number: text("number"),
          amount: text("amount").replace(/\./g, "").replace(",", "."),
          date: text("date"),
          due_date: text("due_date"),
          bank: text("bank"),
          branch: text("branch"),
          drawer: text("drawer"),
          note: text("note"),
        },
        key,
      );
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: noteKeys.all }),
        queryClient.invalidateQueries({ queryKey: ledgerKeys.all }),
      ]);
      toast.success(t("notes.saved"));
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
}

function MoveNote({ note, onClose }: { note: Note; onClose: () => void }) {
  const { t } = useTranslation();
  const moves = NOTE_MOVES[note.status] ?? [];
  const [to, setTo] = useState<NoteStatus>(moves[0]);
  const [cash, setCash] = useState("");
  const [supplier, setSupplier] = useState("");
  const [date, setDate] = useState(todayIso());
  const [comment, setComment] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const needsCash = to === "collected" || to === "paid";
  const needsSupplier = to === "endorsed";
  const cashAccounts = useQuery({ ...cashAccountsQuery(), enabled: needsCash });
  const suppliers = useQuery({
    ...ledgerAccountsQuery({ kind: "supplier", is_active: "true", page_size: 100 }),
    enabled: needsSupplier,
  });
  const ready = (!needsCash || cash) && (!needsSupplier || supplier);
  const save = useNoteWrite(
    () =>
      moveNote(
        note.id,
        {
          to,
          date,
          comment,
          ...(needsCash ? { cash_account: cash } : {}),
          ...(needsSupplier ? { endorsed_to: supplier } : {}),
        },
        key,
      ),
    onClose,
  );

  return (
    <Modal open onClose={onClose} label={t("notes.move")} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) save.mutate();
        }}
      >
        <h2 className="text-cardtitle">
          {t(`notes.kinds.${note.kind}`)} {note.number} · {formatMoney(note.amount, note.currency)}
        </h2>
        <Field label={t("notes.moveTo")} htmlFor="note-move-to" required>
          <SearchableSelect
            id="note-move-to"
            value={to}
            onChange={(value) => {
              setTo(value as NoteStatus);
              setKey(crypto.randomUUID());
            }}
            required
            options={moves.map((value) => ({ value, label: t(`notes.moves.${value}`) }))}
          />
        </Field>
        <p className="text-help text-muted-foreground">{t(`notes.moveHints.${to}`)}</p>
        {needsCash && (
          <Field label={t("notes.fields.cashAccount")} htmlFor="note-move-cash" required>
            <SearchableSelect
              id="note-move-cash"
              value={cash}
              onChange={setCash}
              required
              options={(cashAccounts.data?.results ?? [])
                .filter((one) => one.kind !== "notes" && one.currency === note.currency && one.is_active)
                .map((one) => ({ value: one.id, label: one.name }))}
            />
          </Field>
        )}
        {needsSupplier && (
          <Field label={t("notes.fields.supplier")} htmlFor="note-move-supplier" required>
            <SearchableSelect
              id="note-move-supplier"
              value={supplier}
              onChange={setSupplier}
              required
              options={(suppliers.data?.results ?? [])
                .filter((one) => one.currency === note.currency)
                .map((one) => ({ value: one.id, label: one.name }))}
            />
          </Field>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("notes.fields.moveDate")} htmlFor="note-move-date" required>
            <Input
              type="date"
              value={date}
              min={note.date}
              max={todayIso()}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </Field>
          <Field label={t("notes.fields.comment")} htmlFor="note-move-comment">
            <Input value={comment} maxLength={300} onChange={(event) => setComment(event.target.value)} />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={!ready || save.isPending}>
            {save.isPending ? t("common.saving") : t("notes.moveSubmit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
