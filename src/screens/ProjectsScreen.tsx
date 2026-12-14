import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { errorMessage, supportReference } from "@/api/errors";
import { ledgerKeys } from "@/api/ledger-queries";
import {
  advanceProject,
  cancelProject,
  createProject,
  handOverProject,
  PROJECT_STAGES,
  projectKeys,
  projectsQuery,
  updateProjectStep,
  type Project,
  type ProjectKind,
  type ProjectStage,
  type ProjectStatus,
} from "@/api/project-queries";
import { buildingListQuery, customerListQuery, userListQuery } from "@/api/queries";
import { todayIso } from "@/lib/date";
import { formatDate, formatMoney } from "@/lib/format";
import { canReadProjects, canWriteProjects } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Segmented } from "@/components/ui/segmented";

/** Turkish-style "1.234,50" or "1234.50" to the API's "1234.50". */
function toAmount(text: string): string {
  const trimmed = text.trim();
  return trimmed.includes(",") ? trimmed.replace(/\./g, "").replace(",", ".") : trimmed;
}

/**
 * F11: installation and modernisation projects, from quote to handover, with
 * the instalments that post to the customer's account as they fall due.
 */
export function ProjectsScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const allowed = canReadProjects(role);
  const writes = canWriteProjects(role);
  const [show, setShow] = useState<ProjectStatus>("active");
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const projects = useQuery({ ...projectsQuery({ status: show }), enabled: allowed });

  if (!allowed) return <PlanRestricted titleKey="projects.restricted" />;

  const rows = projects.data?.results ?? [];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title">{t("projects.title")}</h1>
          <p className="text-help text-muted-foreground">{t("projects.intro")}</p>
        </div>
        {writes && (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            {t("projects.add")}
          </Button>
        )}
      </div>
      <Segmented
        name="projects-show"
        label={t("projects.show")}
        labelHidden
        layout="inline"
        options={[
          { value: "active", label: t("projects.status.active") },
          { value: "handed_over", label: t("projects.status.handed_over") },
          { value: "cancelled", label: t("projects.status.cancelled") },
        ]}
        value={show}
        onChange={setShow}
      />

      {projects.isPending ? (
        <TableSkeleton columns={4} rows={4} />
      ) : projects.isError ? (
        <ListError
          message={errorMessage(projects.error, t)}
          reference={supportReference(projects.error)}
          onRetry={() => void projects.refetch()}
        />
      ) : rows.length === 0 ? (
        <p className="text-help text-subtle">{t("projects.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <ProjectRow
              key={row.id}
              project={row}
              writes={writes}
              opened={opened === row.id}
              onToggle={() => setOpened(opened === row.id ? null : row.id)}
            />
          ))}
        </ul>
      )}
      {adding && <AddProject onClose={() => setAdding(false)} />}
    </div>
  );
}

function useProjectWrite<T>(run: (input: T) => Promise<Project>, onDone?: () => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: projectKeys.all }),
        queryClient.invalidateQueries({ queryKey: ledgerKeys.all }),
      ]);
      toast.success(t("projects.saved"));
      onDone?.();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
}

function ProjectRow({
  project,
  writes,
  opened,
  onToggle,
}: {
  project: Project;
  writes: boolean;
  opened: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const [handing, setHanding] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [editing, setEditing] = useState<ProjectStage | null>(null);
  const position = PROJECT_STAGES.indexOf(project.stage);
  const active = project.status === "active";
  const atLast = project.stage === "handover";
  const advance = useProjectWrite(() => advanceProject(project.id));

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-card p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <button
          type="button"
          className="focus-ring flex flex-col items-start text-left"
          aria-expanded={opened}
          onClick={onToggle}
        >
          <span className="text-body font-medium">{project.title}</span>
          <span className="text-help text-muted-foreground">
            {project.customer_name} · {project.building_name} · {t(`projects.kinds.${project.kind}`)}
          </span>
        </button>
        <div className="flex flex-col items-end gap-0.5">
          <span className="text-body font-medium tabular-nums">
            {formatMoney(project.amount, project.currency)}
          </span>
          <span className="text-help text-muted-foreground">
            {t("projects.stageOf", {
              stage: t(`projects.stages.${project.stage}`),
              n: position + 1,
              total: PROJECT_STAGES.length,
            })}
          </span>
        </div>
      </div>
      <div
        className="flex gap-1"
        role="img"
        aria-label={t("projects.stageOf", {
          stage: t(`projects.stages.${project.stage}`),
          n: position + 1,
          total: PROJECT_STAGES.length,
        })}
      >
        {PROJECT_STAGES.map((stage, index) => (
          <span
            key={stage}
            className={index <= position ? "h-1.5 flex-1 rounded bg-primary" : "h-1.5 flex-1 rounded bg-muted"}
          />
        ))}
      </div>
      {active && writes && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setCancelling(true)}>
            {t("projects.cancel")}
          </Button>
          {atLast ? (
            <Button size="sm" onClick={() => setHanding(true)}>
              {t("projects.handover")}
            </Button>
          ) : (
            <Button size="sm" variant="secondary" disabled={advance.isPending} onClick={() => advance.mutate(undefined)}>
              {t("projects.advance", { stage: t(`projects.stages.${PROJECT_STAGES[position + 1]}`) })}
            </Button>
          )}
        </div>
      )}
      {opened && (
        <div className="flex flex-col gap-3 border-t border-border-subtle pt-2">
          <table className="w-full text-help">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1 font-normal">{t("projects.fields.stage")}</th>
                <th className="py-1 font-normal">{t("projects.fields.plannedOn")}</th>
                <th className="py-1 font-normal">{t("projects.fields.doneOn")}</th>
                <th className="py-1 font-normal">{t("projects.fields.responsible")}</th>
                <th className="py-1 font-normal">
                  <span className="sr-only">{t("projects.editStep")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {project.steps.map((step) => (
                <tr key={step.stage} className="border-t border-border-subtle">
                  <td className="py-1">
                    {t(`projects.stages.${step.stage}`)}
                    {step.note && <span className="block text-muted-foreground">{step.note}</span>}
                  </td>
                  <td className="py-1">{step.planned_on ? formatDate(step.planned_on) : "—"}</td>
                  <td className="py-1">{step.done_on ? formatDate(step.done_on) : "—"}</td>
                  <td className="py-1">{step.responsible_name ?? "—"}</td>
                  <td className="py-1 text-right">
                    {active && writes && (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(step.stage)}>
                        {t("projects.editStep")}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {project.instalments.length > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="text-cell font-medium">{t("projects.instalments")}</h3>
              <ul className="flex flex-col gap-0.5">
                {project.instalments.map((row) => (
                  <li key={row.id} className="flex justify-between text-help">
                    <span>
                      {row.label} · {formatDate(row.due_date)}
                    </span>
                    <span className="tabular-nums">
                      {formatMoney(row.amount, project.currency)} ·{" "}
                      {row.posted_on ? t("projects.posted") : t("projects.notPosted")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {project.elevator_name && (
            <p className="text-help">{t("projects.lift", { name: project.elevator_name })}</p>
          )}
          {project.cancel_reason && (
            <p className="text-help text-muted-foreground">
              {t("projects.cancelledBecause", { reason: project.cancel_reason })}
            </p>
          )}
        </div>
      )}
      {editing && (
        <EditStep project={project} stage={editing} onClose={() => setEditing(null)} />
      )}
      {handing && <HandOver project={project} onClose={() => setHanding(false)} />}
      {cancelling && <CancelProject project={project} onClose={() => setCancelling(false)} />}
    </li>
  );
}

type InstalmentRow = { label: string; due_date: string; amount: string };

function AddProject({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<ProjectKind>("installation");
  const [customer, setCustomer] = useState("");
  const [building, setBuilding] = useState("");
  const [manager, setManager] = useState("");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [planned, setPlanned] = useState("");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<InstalmentRow[]>([]);
  const [key] = useState(() => crypto.randomUUID());
  const customers = useQuery(customerListQuery({ page_size: 100 }));
  const buildings = useQuery({
    ...buildingListQuery({ customer, page_size: 100 }),
    enabled: Boolean(customer),
  });
  const team = useQuery(userListQuery({ page_size: 100, is_active: true }));
  const sum = rows.reduce((total, row) => total + Number(toAmount(row.amount) || 0), 0);
  const balanced = rows.length === 0 || Math.abs(sum - Number(toAmount(amount) || 0)) < 0.005;
  const ready = customer && building && title.trim() && balanced;
  const save = useProjectWrite(
    () =>
      createProject(
        {
          kind,
          customer,
          building,
          title: title.trim(),
          amount: toAmount(amount) || "0",
          manager: manager || null,
          planned_handover: planned || null,
          notes,
          instalments: rows.map((row) => ({ ...row, amount: toAmount(row.amount) })),
        },
        key,
      ),
    onClose,
  );
  const change = (index: number, patch: Partial<InstalmentRow>) =>
    setRows(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  return (
    <Modal open onClose={onClose} label={t("projects.add")} className="max-w-2xl">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) save.mutate(undefined);
        }}
      >
        <h2 className="text-cardtitle">{t("projects.add")}</h2>
        <Segmented
          name="project-kind"
          label={t("projects.fields.kind")}
          layout="inline"
          options={[
            { value: "installation", label: t("projects.kinds.installation") },
            { value: "modernisation", label: t("projects.kinds.modernisation") },
          ]}
          value={kind}
          onChange={setKind}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("projects.fields.customer")} htmlFor="project-customer" required>
            <SearchableSelect
              id="project-customer"
              value={customer}
              onChange={(value) => {
                setCustomer(value);
                setBuilding("");
              }}
              required
              options={(customers.data?.results ?? []).map((one) => ({ value: one.id, label: one.legal_name }))}
            />
          </Field>
          <Field label={t("projects.fields.building")} htmlFor="project-building" required>
            <SearchableSelect
              id="project-building"
              value={building}
              onChange={setBuilding}
              required
              disabled={!customer}
              options={(buildings.data?.results ?? []).map((one) => ({ value: one.id, label: one.name }))}
            />
          </Field>
          <Field label={t("projects.fields.title")} htmlFor="project-title" required>
            <Input
              id="project-title"
              value={title}
              maxLength={150}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
          </Field>
          <Field label={t("projects.fields.manager")} htmlFor="project-manager">
            <SearchableSelect
              id="project-manager"
              value={manager}
              onChange={setManager}
              options={(team.data?.results ?? []).map((one) => ({ value: one.id, label: one.full_name }))}
            />
          </Field>
          <Field label={t("projects.fields.amount")} htmlFor="project-amount" hint={t("projects.fields.amountHint")}>
            <Input
              id="project-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label={t("projects.fields.plannedHandover")} htmlFor="project-planned">
            <Input
              id="project-planned"
              type="date"
              value={planned}
              min={todayIso()}
              onChange={(event) => setPlanned(event.target.value)}
            />
          </Field>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-cell font-medium">{t("projects.instalments")}</h3>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setRows([...rows, { label: "", due_date: "", amount: "" }])}
            >
              <Plus aria-hidden="true" />
              {t("projects.addInstalment")}
            </Button>
          </div>
          <p className="text-help text-muted-foreground">{t("projects.instalmentsHint")}</p>
          {rows.map((row, index) => (
            <div key={index} className="grid grid-cols-[1fr_auto_auto_auto] items-end gap-2">
              <Field label={t("projects.fields.instalmentLabel")} htmlFor={`instalment-label-${index}`}>
                <Input
                  id={`instalment-label-${index}`}
                  value={row.label}
                  maxLength={100}
                  required
                  onChange={(event) => change(index, { label: event.target.value })}
                />
              </Field>
              <Field label={t("projects.fields.dueDate")} htmlFor={`instalment-due-${index}`}>
                <Input
                  id={`instalment-due-${index}`}
                  type="date"
                  value={row.due_date}
                  required
                  onChange={(event) => change(index, { due_date: event.target.value })}
                />
              </Field>
              <Field label={t("projects.fields.amount")} htmlFor={`instalment-amount-${index}`}>
                <Input
                  id={`instalment-amount-${index}`}
                  inputMode="decimal"
                  value={row.amount}
                  required
                  onChange={(event) => change(index, { amount: event.target.value })}
                />
              </Field>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t("projects.removeInstalment")}
                onClick={() => setRows(rows.filter((_, at) => at !== index))}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          ))}
          {!balanced && <p className="text-help text-destructive">{t("projects.unbalanced")}</p>}
        </div>
        <Field label={t("projects.fields.notes")} htmlFor="project-notes">
          <Textarea id="project-notes" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={!ready || save.isPending}>
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function EditStep({ project, stage, onClose }: { project: Project; stage: ProjectStage; onClose: () => void }) {
  const { t } = useTranslation();
  const current = project.steps.find((step) => step.stage === stage);
  const [planned, setPlanned] = useState(current?.planned_on ?? "");
  const [responsible, setResponsible] = useState(current?.responsible ?? "");
  const [note, setNote] = useState(current?.note ?? "");
  const team = useQuery(userListQuery({ page_size: 100, is_active: true }));
  const save = useProjectWrite(
    () =>
      updateProjectStep(project.id, {
        stage,
        planned_on: planned || null,
        responsible: responsible || null,
        note,
      }),
    onClose,
  );

  return (
    <Modal open onClose={onClose} label={t("projects.editStep")} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined);
        }}
      >
        <h2 className="text-cardtitle">{t(`projects.stages.${stage}`)}</h2>
        <Field label={t("projects.fields.plannedOn")} htmlFor="step-planned">
          <Input id="step-planned" type="date" value={planned} onChange={(event) => setPlanned(event.target.value)} />
        </Field>
        <Field label={t("projects.fields.responsible")} htmlFor="step-responsible">
          <SearchableSelect
            id="step-responsible"
            value={responsible}
            onChange={setResponsible}
            options={(team.data?.results ?? []).map((one) => ({ value: one.id, label: one.full_name }))}
          />
        </Field>
        <Field label={t("projects.fields.note")} htmlFor="step-note">
          <Textarea id="step-note" rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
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
    </Modal>
  );
}

function HandOver({ project, onClose }: { project: Project; onClose: () => void }) {
  const { t } = useTranslation();
  const [values, setValues] = useState({
    name: "",
    registration_number: "",
    brand: "",
    serial_number: "",
    ce_certificate_number: "",
    commissioning_date: todayIso(),
  });
  const save = useProjectWrite(
    () =>
      handOverProject(project.id, {
        ...values,
        commissioning_date: values.commissioning_date || null,
      }),
    onClose,
  );
  const field = (name: keyof typeof values, max: number) => (
    <Field label={t(`projects.handoverFields.${name}`)} htmlFor={`handover-${name}`}>
      <Input
        id={`handover-${name}`}
        value={values[name]}
        maxLength={max}
        onChange={(event) => setValues({ ...values, [name]: event.target.value })}
      />
    </Field>
  );

  return (
    <Modal open onClose={onClose} label={t("projects.handover")} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined);
        }}
      >
        <h2 className="text-cardtitle">{t("projects.handover")}</h2>
        <p className="text-help text-muted-foreground">
          {project.kind === "modernisation" && project.elevator
            ? t("projects.handoverHintUpdate")
            : t("projects.handoverHintCreate")}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {field("name", 100)}
          {field("registration_number", 30)}
          {field("brand", 100)}
          {field("serial_number", 100)}
          {field("ce_certificate_number", 60)}
          <Field label={t("projects.handoverFields.commissioning_date")} htmlFor="handover-commissioning">
            <Input
              id="handover-commissioning"
              type="date"
              value={values.commissioning_date}
              max={todayIso()}
              onChange={(event) => setValues({ ...values, commissioning_date: event.target.value })}
            />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t("common.saving") : t("projects.handoverSubmit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CancelProject({ project, onClose }: { project: Project; onClose: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const save = useProjectWrite(() => cancelProject(project.id, reason.trim()), onClose);

  return (
    <Modal open onClose={onClose} label={t("projects.cancel")} className="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim()) save.mutate(undefined);
        }}
      >
        <h2 className="text-cardtitle">{t("projects.cancelTitle", { title: project.title })}</h2>
        <p className="text-help text-muted-foreground">{t("projects.cancelHint")}</p>
        <Field label={t("projects.fields.cancelReason")} htmlFor="project-cancel-reason" required>
          <Textarea
            id="project-cancel-reason"
            rows={2}
            maxLength={500}
            value={reason}
            required
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.back")}
          </Button>
          <Button type="submit" variant="destructive" disabled={!reason.trim() || save.isPending}>
            {save.isPending ? t("common.saving") : t("projects.cancelSubmit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
