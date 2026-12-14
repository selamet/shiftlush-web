import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, X } from "lucide-react";
import { errorMessage, supportReference } from "@/api/errors";
import {
  balanceQuery,
  messagingKeys,
  messagingSettingsQuery,
  saveMessagingSettings,
  sendBulkSms,
  sendTestSms,
  smsMessagesQuery,
  type BulkResult,
  type EventTemplate,
  type MessagingSettings,
} from "@/api/messaging-queries";
import { customerListQuery } from "@/api/queries";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { ListError, TableSkeleton } from "@/components/list/ListStates";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Segmented } from "@/components/ui/segmented";
import type { Role } from "@/components/layout/nav-config";

type Tab = "send" | "settings" | "log";

/** `messaging`: the owner and admin change and send; operations reads. */
export function canReadMessaging(role: Role | null): boolean {
  return role === "owner" || role === "admin" || role === "operations";
}
function canWriteMessaging(role: Role | null): boolean {
  return role === "owner" || role === "admin";
}

/**
 * SMS (F7): the firm's own provider account, which events text the customer,
 * bulk messages and the log of everything sent.
 */
export function MessagesScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const writer = canWriteMessaging(role);
  const tabs: Tab[] = writer ? ["send", "settings", "log"] : ["log"];
  const [chosen, setChosen] = useState<Tab>(tabs[0]);
  const tab = tabs.includes(chosen) ? chosen : tabs[0];
  const settings = useQuery({ ...messagingSettingsQuery(), enabled: canReadMessaging(role) });

  if (!canReadMessaging(role)) return <PlanRestricted titleKey="messaging.restricted" />;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-title">{t("messaging.title")}</h1>
        <p className="text-help text-muted-foreground">{t("messaging.intro")}</p>
      </div>
      {tabs.length > 1 && (
        <Segmented
          name="messaging-tab"
          label={t("messaging.title")}
          labelHidden
          layout="inline"
          options={tabs.map((value) => ({ value, label: t(`messaging.tabs.${value}`) }))}
          value={tab}
          onChange={setChosen}
        />
      )}
      {settings.isPending && tab !== "log" ? (
        <TableSkeleton columns={2} rows={4} />
      ) : settings.isError && tab !== "log" ? (
        <ListError
          message={errorMessage(settings.error, t)}
          reference={supportReference(settings.error)}
          onRetry={() => void settings.refetch()}
        />
      ) : (
        <>
          {tab === "send" && settings.data && <BulkSend account={settings.data} />}
          {tab === "settings" && settings.data && <SettingsForm account={settings.data} />}
          {tab === "log" && <MessageLog />}
        </>
      )}
    </div>
  );
}

// Bulk -------------------------------------------------------------------------------

function BulkSend({ account }: { account: MessagingSettings }) {
  const { t } = useTranslation();
  const customers = useQuery(customerListQuery({ is_active: true, page_size: 100 }));
  const [everyone, setEveryone] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [commercial, setCommercial] = useState(false);
  const [counted, setCounted] = useState<BulkResult | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const ready = text.trim().length > 0 && (everyone || picked.length > 0);
  const body = () => ({
    text: text.trim(),
    commercial,
    all_active: everyone,
    ...(everyone ? {} : { customers: picked }),
  });
  const count = useMutation({
    mutationFn: () => sendBulkSms({ ...body(), dry_run: true }),
    onSuccess: setCounted,
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  const send = useMutation({
    mutationFn: () => sendBulkSms({ ...body(), dry_run: false }, key),
    onSuccess: (result) => {
      toast.success(t("messaging.bulk.sent", { count: result.queued }));
      setText("");
      setCounted(null);
      setKey(crypto.randomUUID());
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  const names = new Map((customers.data?.results ?? []).map((one) => [one.id, one.legal_name]));
  const changed = () => setCounted(null);

  if (account.provider === "none") {
    return <p className="text-help text-muted-foreground">{t("messaging.notSetUp")}</p>;
  }
  return (
    <section className="flex flex-col gap-4">
      <Segmented
        name="bulk-who"
        label={t("messaging.bulk.who")}
        layout="inline"
        options={[
          { value: "all", label: t("messaging.bulk.allActive") },
          { value: "picked", label: t("messaging.bulk.picked") },
        ]}
        value={everyone ? "all" : "picked"}
        onChange={(value) => {
          setEveryone(value === "all");
          changed();
        }}
      />
      {!everyone && (
        <div className="flex flex-col gap-2">
          <Field label={t("messaging.bulk.addCustomer")} htmlFor="bulk-customer">
            <SearchableSelect
              id="bulk-customer"
              value=""
              onChange={(id) => {
                if (id && !picked.includes(id)) setPicked([...picked, id]);
                changed();
              }}
              options={(customers.data?.results ?? [])
                .filter((one) => !picked.includes(one.id))
                .map((one) => ({ value: one.id, label: one.legal_name }))}
            />
          </Field>
          <ul className="flex flex-wrap gap-1.5">
            {picked.map((id) => (
              <li key={id} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-help">
                {names.get(id) ?? id}
                <button
                  type="button"
                  aria-label={t("messaging.bulk.remove", { name: names.get(id) ?? "" })}
                  className="focus-ring rounded-full"
                  onClick={() => {
                    setPicked(picked.filter((one) => one !== id));
                    changed();
                  }}
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Field
        label={t("messaging.bulk.text")}
        htmlFor="bulk-text"
        hint={t("messaging.bulk.length", { count: text.length })}
      >
        <Textarea
          id="bulk-text"
          rows={4}
          maxLength={600}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            changed();
          }}
        />
      </Field>
      <label className="flex items-start gap-2.5">
        <input
          type="checkbox"
          className="checkbox mt-0.5"
          checked={commercial}
          onChange={(event) => {
            setCommercial(event.target.checked);
            changed();
          }}
        />
        <span className="flex flex-col leading-tight">
          <span className="text-body">{t("messaging.bulk.commercial")}</span>
          <span className="text-help text-muted-foreground">
            {account.opt_out_text ? t("messaging.bulk.commercialHint") : t("messaging.bulk.commercialNoOptOut")}
          </span>
        </span>
      </label>
      {counted && (
        <p role="status" className="text-body">
          {t("messaging.bulk.counted", { count: counted.queued })}
          {counted.no_phone > 0 && ` ${t("messaging.bulk.noPhone", { count: counted.no_phone })}`}
          {counted.no_consent > 0 && ` ${t("messaging.bulk.noConsent", { count: counted.no_consent })}`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!ready || count.isPending} onClick={() => count.mutate()}>
          {t("messaging.bulk.count")}
        </Button>
        <Button disabled={!counted || counted.queued === 0 || send.isPending} onClick={() => send.mutate()}>
          <Send aria-hidden="true" />
          {t("messaging.bulk.send", { count: counted?.queued ?? 0 })}
        </Button>
      </div>
    </section>
  );
}

// Settings ---------------------------------------------------------------------------

function SettingsForm({ account }: { account: MessagingSettings }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [provider, setProvider] = useState<string>(account.provider ?? "none");
  const [events, setEvents] = useState<EventTemplate[]>(account.events);
  const [phone, setPhone] = useState("");
  const [testKey, setTestKey] = useState(() => crypto.randomUUID());
  const configured = account.provider !== "none";
  const balance = useQuery(balanceQuery(configured));

  const save = useMutation({
    mutationFn: (form: FormData) => {
      const password = String(form.get("password") ?? "");
      return saveMessagingSettings({
        provider: provider as "none" | "netgsm",
        username: String(form.get("username") ?? "").trim(),
        sender: String(form.get("sender") ?? "").trim(),
        opt_out_text: String(form.get("opt_out_text") ?? "").trim(),
        ...(password ? { password } : {}),
        events: events.map((one) => ({
          event: one.event,
          enabled: one.enabled,
          template: one.template === one.default ? "" : one.template,
        })),
      });
    },
    onSuccess: async (saved) => {
      queryClient.setQueryData(messagingKeys.settings, saved);
      await queryClient.invalidateQueries({ queryKey: messagingKeys.balance });
      toast.success(t("messaging.settings.saved"));
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });
  const test = useMutation({
    mutationFn: () => sendTestSms(phone, testKey),
    onSuccess: async () => {
      toast.success(t("messaging.settings.testQueued"));
      setTestKey(crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: ["messaging", "messages"] });
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(new FormData(event.currentTarget));
      }}
    >
      <section className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-card p-4">
        <h2 className="text-cardtitle">{t("messaging.settings.account")}</h2>
        <p className="text-help text-muted-foreground">{t("messaging.settings.accountHint")}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("messaging.settings.provider")} htmlFor="sms-provider">
            <SearchableSelect
              id="sms-provider"
              value={provider}
              onChange={setProvider}
              options={[
                { value: "none", label: t("messaging.providers.none") },
                { value: "netgsm", label: "Netgsm" },
              ]}
            />
          </Field>
          <Field label={t("messaging.settings.sender")} htmlFor="sms-sender" hint={t("messaging.settings.senderHint")}>
            <Input name="sender" maxLength={11} defaultValue={account.sender ?? ""} />
          </Field>
          <Field label={t("messaging.settings.username")} htmlFor="sms-username">
            <Input name="username" autoComplete="off" defaultValue={account.username ?? ""} />
          </Field>
          <Field
            label={t("messaging.settings.password")}
            htmlFor="sms-password"
            hint={account.has_password ? t("messaging.settings.passwordKept") : undefined}
          >
            <Input name="password" type="password" autoComplete="new-password" />
          </Field>
        </div>
        <Field label={t("messaging.settings.optOut")} htmlFor="sms-opt-out" hint={t("messaging.settings.optOutHint")}>
          <Input name="opt_out_text" maxLength={80} defaultValue={account.opt_out_text ?? ""} />
        </Field>
        {configured && (
          <p className="text-help text-muted-foreground">
            {balance.data?.balance != null
              ? t("messaging.settings.balance", { balance: balance.data.balance })
              : balance.data?.error || (balance.isPending ? t("messaging.settings.balanceLoading") : "")}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-card p-4">
        <h2 className="text-cardtitle">{t("messaging.settings.events")}</h2>
        {events.map((one, index) => (
          <div key={one.event} className="flex flex-col gap-2 border-t border-border-subtle pt-3 first:border-t-0 first:pt-0">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                className="checkbox"
                checked={one.enabled}
                onChange={(event) =>
                  setEvents(events.map((row, at) => (at === index ? { ...row, enabled: event.target.checked } : row)))
                }
              />
              <span className="text-body font-medium">{t(`messaging.events.${one.event}`)}</span>
            </label>
            <Textarea
              aria-label={t("messaging.settings.template", { event: t(`messaging.events.${one.event}`) })}
              rows={2}
              maxLength={300}
              value={one.template}
              onChange={(event) =>
                setEvents(events.map((row, at) => (at === index ? { ...row, template: event.target.value } : row)))
              }
            />
            <span className="text-help text-muted-foreground">
              {t("messaging.settings.placeholders", { list: one.placeholders.map((name) => `{${name}}`).join(" ") })}
            </span>
          </div>
        ))}
      </section>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-end gap-2">
          <Field label={t("messaging.settings.testPhone")} htmlFor="sms-test-phone">
            <Input
              id="sms-test-phone"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="w-44"
            />
          </Field>
          <Button type="button" variant="secondary" disabled={!configured || !phone || test.isPending} onClick={() => test.mutate()}>
            {t("messaging.settings.test")}
          </Button>
        </div>
        <Button type="submit" disabled={save.isPending} className="min-w-32">
          {save.isPending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </form>
  );
}

// Log --------------------------------------------------------------------------------

function MessageLog() {
  const { t } = useTranslation();
  const messages = useQuery(smsMessagesQuery());
  if (messages.isPending) return <TableSkeleton columns={4} rows={5} />;
  if (messages.isError) {
    return (
      <ListError
        message={errorMessage(messages.error, t)}
        reference={supportReference(messages.error)}
        onRetry={() => void messages.refetch()}
      />
    );
  }
  if (messages.data.results.length === 0) {
    return <p className="text-help text-subtle">{t("messaging.log.empty")}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {messages.data.results.map((row) => (
        <li key={row.id} className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-card p-3">
          <span className="flex flex-wrap items-center justify-between gap-2 text-help text-muted-foreground">
            <span>
              {t(`messaging.events.${row.event}`)} · +{row.phone}
            </span>
            <span className={row.status === "failed" ? "text-destructive" : undefined}>
              {t(`messaging.status.${row.status}`)} · {formatDateTime(row.sent_at ?? row.created_at)}
            </span>
          </span>
          <span className="text-body">{row.text}</span>
          {row.error && <span className="text-help text-destructive">{row.error}</span>}
        </li>
      ))}
    </ul>
  );
}
