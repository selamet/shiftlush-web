import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { attentionQuery, type Attention } from "@/api/queries";
import { toDisplay, todayIso } from "@/lib/date";
import { overdueFilter } from "@/lib/plan";
import { cn } from "@/lib/utils";
import { DetailError, DetailSkeleton } from "@/components/list/ListStates";

/** One count and the list it opens. */
export interface AttentionCard {
  key: string;
  labelKey: string;
  count: number;
  to: "/plan" | "/faults" | "/maintenance-visits" | "/contracts" | "/inspections" | "/billing";
  search: Record<string, string>;
  /** Red rather than amber: someone may be waiting in a lift, or a seal is near. */
  urgent?: boolean;
}

export interface AttentionGroup {
  titleKey: string;
  cards: AttentionCard[];
}

/**
 * The cards, in the order the office deals with them: people and lifts first,
 * paperwork last. A section the role may not read arrives null and is left
 * out. Each card's link is the list the server counted, with the same filters,
 * so the number on the card is the number of rows it opens.
 */
export function attentionGroups(data: Attention, today: string): AttentionGroup[] {
  const groups: AttentionGroup[] = [];
  if (data.faults) {
    groups.push({
      titleKey: "home.groups.faults",
      cards: [
        { key: "emergency", labelKey: "home.cards.emergency", count: data.faults.emergency, to: "/faults", search: { priority: "emergency" }, urgent: true },
        { key: "unassignedFaults", labelKey: "home.cards.unassignedFaults", count: data.faults.unassigned, to: "/faults", search: { status: "open" } },
        { key: "activeFaults", labelKey: "home.cards.activeFaults", count: data.faults.active, to: "/faults", search: {} },
      ],
    });
  }
  const work: AttentionCard[] = [];
  if (data.plan) {
    work.push(
      { key: "overdue", labelKey: "home.cards.overdue", count: data.plan.overdue, to: "/plan", search: overdueFilter(today) },
      { key: "unassigned", labelKey: "home.cards.unassigned", count: data.plan.unassigned, to: "/plan", search: { status: "planned", unassigned: "true" } },
    );
  }
  if (data.visits) {
    work.push({
      key: "attention",
      labelKey: "home.cards.attention",
      count: data.visits.attention_without_fault,
      to: "/maintenance-visits",
      search: { attention: "true", has_fault: "false", visit_date_after: data.visits.since },
    });
  }
  if (data.inspections) {
    work.push(
      { key: "inspections", labelKey: "home.cards.inspections", count: data.inspections.due, to: "/inspections", search: { days: "30" } },
    );
  }
  if (work.length > 0) groups.push({ titleKey: "home.groups.work", cards: work });
  const money: AttentionCard[] = [];
  if (data.contracts) {
    money.push(
      { key: "ending", labelKey: "home.cards.ending", count: data.contracts.ending, to: "/contracts", search: { status: "active", ending_within: "30d" } },
      { key: "drafts", labelKey: "home.cards.drafts", count: data.contracts.drafts, to: "/contracts", search: { status: "draft" } },
    );
  }
  if (data.billing) {
    money.push(
      { key: "needsPrice", labelKey: "home.cards.needsPrice", count: data.billing.needs_price, to: "/billing", search: { status: "draft", needs_price: "true" } },
    );
  }
  if (money.length > 0) groups.push({ titleKey: "home.groups.money", cards: money });
  return groups;
}

/**
 * The office's first screen: what needs it today, each as a count that opens
 * the list behind it. Numbers only — no charts — because the question every
 * morning is "what do I do first", and a number with a link answers it.
 */
export function OfficeHomeScreen() {
  const { t } = useTranslation();
  const query = useQuery(attentionQuery());
  const today = todayIso();

  if (query.isPending) return <DetailSkeleton />;
  if (query.isError || !query.data) {
    return <DetailError error={query.error} onRetry={() => void query.refetch()} back={{ to: "/elevators", labelKey: "elevator.title" }} />;
  }

  const groups = attentionGroups(query.data, today);
  const waiting = groups.flatMap((group) => group.cards).reduce((sum, card) => sum + card.count, 0);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-title">{t("home.title")}</h1>
        <p className="text-help text-muted-foreground">
          {toDisplay(today)} · {waiting > 0 ? t("home.intro") : t("home.allClear")}
        </p>
      </div>
      {groups.map((group) => (
        <section key={group.titleKey} className="flex flex-col gap-2">
          <h2 className="text-label text-muted-foreground">{t(group.titleKey)}</h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {group.cards.map((card) => (
              <li key={card.key}>
                <Link
                  to={card.to}
                  search={card.search}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-lg border bg-card p-4 hover:bg-muted",
                    card.count === 0 && "border-border-subtle",
                    card.count > 0 && (card.urgent ? "border-destructive" : "border-warning"),
                  )}
                >
                  <span className="flex flex-col gap-0.5">
                    <span
                      className={cn(
                        "tnum text-title",
                        card.count === 0 && "text-subtle",
                        card.count > 0 && (card.urgent ? "text-destructive" : "text-warning"),
                      )}
                    >
                      {card.count}
                    </span>
                    <span className="text-body">{t(card.labelKey)}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
