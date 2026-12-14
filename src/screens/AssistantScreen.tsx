import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Send, Sparkles } from "lucide-react";
import { askAssistant, type AssistantSource } from "@/api/assistant-queries";
import { errorMessage } from "@/api/errors";
import { canAskAssistant, splitCitations } from "@/lib/assistant";
import { useSession } from "@/lib/session";
import { PlanRestricted } from "@/components/plan/PlanRestricted";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";

type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; sources: AssistantSource[] };

/** Kept for the tab's life, so moving to a cited record and back keeps the chat. */
const STORAGE_KEY = "assistant.conversation";

function stored(): Message[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Message[]) : [];
  } catch {
    return [];
  }
}

const SUGGESTIONS = ["today", "openFaults", "maintenanceWeek"] as const;

/**
 * F12: questions about the firm's own records, answered from read-only tools
 * on the server, each answer linking to the records it used.
 */
export function AssistantScreen() {
  const { t } = useTranslation();
  const { role } = useSession();
  const [messages, setMessages] = useState<Message[]>(stored);
  const [draft, setDraft] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages]);

  const ask = useMutation({
    mutationFn: (question: string) =>
      askAssistant(
        question,
        messages.map((message) => ({ role: message.role, content: message.content })),
      ),
    onMutate: (question) => setMessages((current) => [...current, { role: "user", content: question }]),
    onSuccess: (answer) => {
      setRemaining(answer.remaining);
      setMessages((current) => [
        ...current,
        { role: "assistant", content: answer.answer, sources: answer.sources },
      ]);
    },
    onError: () => setMessages((current) => current.slice(0, -1)),
  });

  if (!canAskAssistant(role)) return <PlanRestricted titleKey="assistant.title" />;

  const send = (question: string) => {
    const text = question.trim();
    if (!text || ask.isPending) return;
    setDraft("");
    ask.mutate(text);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title">{t("assistant.title")}</h1>
          <p className="text-help text-muted-foreground">{t("assistant.intro")}</p>
        </div>
        {messages.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setMessages([])}>
            {t("assistant.newChat")}
          </Button>
        )}
      </div>

      {messages.length === 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-help text-muted-foreground">{t("assistant.tryAsking")}</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((key) => (
              <Button key={key} variant="secondary" size="sm" onClick={() => send(t(`assistant.suggestions.${key}`))}>
                {t(`assistant.suggestions.${key}`)}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <ol className="flex flex-col gap-3" aria-live="polite">
          {messages.map((message, index) =>
            message.role === "user" ? (
              <li key={index} className="self-end rounded-lg bg-primary/10 px-3 py-2 text-body">
                {message.content}
              </li>
            ) : (
              <li key={index} className="flex gap-2 rounded-lg border border-border-subtle bg-card p-3">
                <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                <Answer content={message.content} sources={message.sources} />
              </li>
            ),
          )}
          {ask.isPending && (
            <li className="text-help text-muted-foreground">{t("assistant.thinking")}</li>
          )}
        </ol>
      )}
      <div ref={end} />

      {ask.isError && <Alert tone="error" title={errorMessage(ask.error, t)} />}

      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
      >
        <label htmlFor="assistant-question" className="sr-only">
          {t("assistant.question")}
        </label>
        <Textarea
          id="assistant-question"
          rows={2}
          maxLength={1000}
          value={draft}
          placeholder={t("assistant.placeholder")}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send(draft);
            }
          }}
          className="flex-1"
        />
        <Button type="submit" disabled={!draft.trim() || ask.isPending}>
          <Send aria-hidden="true" />
          {t("assistant.send")}
        </Button>
      </form>
      <p className="text-help text-subtle">
        {t("assistant.readOnly")}
        {remaining !== null && ` ${t("assistant.remaining", { count: remaining })}`}
      </p>
    </div>
  );
}

function Answer({ content, sources }: { content: string; sources: AssistantSource[] }) {
  const { t } = useTranslation();
  const byKey = new Map(sources.map((source) => [source.key, source]));
  const numbers = new Map(sources.map((source, index) => [source.key, index + 1]));

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="whitespace-pre-line text-body">
        {splitCitations(content).map((part, index) =>
          "text" in part ? (
            <span key={index}>{part.text}</span>
          ) : byKey.has(part.key) ? (
            <sup key={index} className="text-primary">
              [{numbers.get(part.key)}]
            </sup>
          ) : null,
        )}
      </p>
      {sources.length > 0 && (
        <ol className="flex flex-col gap-0.5 border-t border-border-subtle pt-2">
          {sources.map((source, index) => (
            <li key={source.key} className="text-help">
              <span className="text-muted-foreground">[{index + 1}] </span>
              <SourceLink source={source} />
              <span className="text-muted-foreground"> · {t(`assistant.sourceTypes.${source.type}`)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function SourceLink({ source }: { source: AssistantSource }) {
  const className = "text-primary hover:underline";
  if (source.type === "fault") {
    return (
      <Link to="/faults/$id" params={{ id: source.id }} className={className}>
        {source.label}
      </Link>
    );
  }
  if (source.type === "customer") {
    return (
      <Link to="/customers/$id" params={{ id: source.id }} className={className}>
        {source.label}
      </Link>
    );
  }
  return (
    <Link to="/plan" className={className}>
      {source.label}
    </Link>
  );
}
