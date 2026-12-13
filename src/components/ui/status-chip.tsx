import * as React from "react";
import {
  AlarmClock,
  Check,
  CircleHelp,
  MapPin,
  Pause,
  RotateCcw,
  Siren,
  TriangleAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { enumLabel, isUnknownEnum } from "@/lib/i18n";
import { useTranslation } from "react-i18next";

/**
 * Enum states are colourless on purpose.
 *
 * Colour in this system is reserved for inspection labels, which are *data*
 * (see InspectionLabel). Status is separated by weight and icon instead: the
 * expected value is silent so that scanning 500 rows stays fast, and the chip
 * gets heavier as the deviation gets more consequential.
 */
type ChipWeight =
  /** Expected state — renders as plain text, no chip. Most rows are this. */
  | "silent"
  /** Reversible deviation. */
  | "outline"
  /**
   * Heaviest: a state that cannot be undone — terminated, sealed, a visit that
   * never got through the door, a deletion. Never "urgent" or "look here":
   * urgency is carried by placement (the 3 px row stripe), so that the one
   * weight meaning "this is final" keeps meaning it.
   */
  | "ink"
  /** On file but not operating. */
  | "recessed"
  /** Assigned by the system, not user-selectable. */
  | "dashed";

const weightClass: Record<Exclude<ChipWeight, "silent">, string> = {
  outline: "border border-border-strong text-foreground",
  ink: "bg-foreground text-background border border-transparent",
  recessed: "bg-muted text-muted-foreground border border-transparent",
  dashed: "border border-dashed border-border-strong text-muted-foreground",
};

interface ChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  weight: ChipWeight;
  icon?: React.ComponentType<{ className?: string }>;
}

export function StatusChip({ weight, icon: Icon, className, children, ...props }: ChipProps) {
  if (weight === "silent") {
    return (
      <span className={cn("text-cell text-muted-foreground", className)} {...props}>
        {children}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-help font-medium whitespace-nowrap",
        weightClass[weight],
        className,
      )}
      {...props}
    >
      {Icon && <Icon className="size-3 shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Weight alone carries the distinction; only `suspended` also takes an icon.
 *
 * An icon on every state would make the icon meaningless — it stops being a
 * signal and becomes decoration, and the weight scale it was meant to
 * reinforce gets harder to read at a glance across 500 rows.
 */
const ELEVATOR_STATUS: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  active: { weight: "silent" },
  suspended: { weight: "outline", icon: Pause },
  sealed: { weight: "ink" },
  out_of_service: { weight: "recessed" },
  uncontracted: { weight: "dashed" },
};

const CONTRACT_STATUS: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  draft: { weight: "dashed" },
  active: { weight: "silent" },
  expired: { weight: "outline" },
  terminated: { weight: "ink" },
  renewed: { weight: "recessed" },
};

function EnumChip({
  namespace,
  value,
  map,
}: {
  namespace: string;
  value: string;
  map: Record<string, { weight: ChipWeight; icon?: typeof Pause }>;
}) {
  if (isUnknownEnum(namespace, value)) return <UnknownEnumChip value={value} />;
  const spec = map[value] ?? { weight: "outline" as ChipWeight };
  return (
    <StatusChip weight={spec.weight} icon={spec.icon}>
      {enumLabel(namespace, value)}
    </StatusChip>
  );
}

export function ElevatorStatusChip({ value }: { value: string }) {
  return <EnumChip namespace="elevator.status" value={value} map={ELEVATOR_STATUS} />;
}

export function ContractStatusChip({ value }: { value: string }) {
  return <EnumChip namespace="contract.status" value={value} map={CONTRACT_STATUS} />;
}

/**
 * A completed visit is the expected row and stays silent. The two that are not
 * mean a lift went without its maintenance, which is a regulatory fact rather
 * than a style choice — so `access_denied`, where nobody even reached the lift,
 * takes the heaviest weight, and `incomplete` the reversible one.
 */
const VISIT_STATUS: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  completed: { weight: "silent" },
  incomplete: { weight: "outline" },
  access_denied: { weight: "ink" },
};

export function VisitStatusChip({ value }: { value: string }) {
  return <EnumChip namespace="visit.status" value={value} map={VISIT_STATUS} />;
}

/**
 * The one checklist answer that asks somebody to do something carries the only
 * icon. "OK" is most of every visit and stays plain text; "not applicable" is
 * on file but says nothing about the lift, so it recedes.
 */
const CHECKLIST_RESULT: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  ok: { weight: "silent" },
  attention_needed: { weight: "outline", icon: TriangleAlert },
  not_applicable: { weight: "recessed" },
};

/**
 * A plan row's state. `planned` is most of a month and stays plain text;
 * `done` is the outcome the plan exists for and carries a tick; `cancelled`
 * is on file but asks nothing of anyone, so it recedes.
 */
const PLAN_STATUS: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  planned: { weight: "silent" },
  done: { weight: "outline", icon: Check },
  cancelled: { weight: "recessed" },
};

export function PlanStatusChip({ value }: { value: string }) {
  return <EnumChip namespace="plan.status" value={value} map={PLAN_STATUS} />;
}

/**
 * The two things about a plan row that need somebody's attention, each with
 * its own word and icon so neither depends on colour. Both are outlined: a late
 * lift is urgent, not final, and the filled weight is kept for what cannot be
 * undone. Where it matters most — the technician's list — the row's stripe
 * carries the urgency, so the chip only has to name it.
 */
export function PlanFlagChips({
  overdue,
  tried,
  overdueLabel,
  triedLabel,
}: {
  overdue: boolean;
  tried: boolean;
  overdueLabel: string;
  triedLabel: string;
}) {
  if (!overdue && !tried) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {overdue && (
        <StatusChip weight="outline" icon={AlarmClock}>
          {overdueLabel}
        </StatusChip>
      )}
      {tried && (
        <StatusChip weight="outline" icon={RotateCcw}>
          {triedLabel}
        </StatusChip>
      )}
    </span>
  );
}

/**
 * A fault's priority. An emergency is somebody trapped in a lift, and it has
 * to be unmistakable on a board of twenty rows read across a room: a siren,
 * the word itself, and the row's 3 px stripe — none of which depends on telling
 * one colour from another, and none of which borrows the filled weight, which
 * is kept for what cannot be undone. A normal report is the quiet default.
 */
const FAULT_PRIORITY: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  // Outline with its siren and its word: an emergency is the most urgent
  // thing on the board, but urgent is not final. The row carries the stripe.
  emergency: { weight: "outline", icon: Siren },
  high: { weight: "outline", icon: TriangleAlert },
  normal: { weight: "silent" },
};

export function FaultPriorityChip({ value }: { value: string }) {
  return <EnumChip namespace="fault.priority" value={value} map={FAULT_PRIORITY} />;
}

/**
 * Where a fault stands. "Open" — nobody sent yet — is the deviation the board
 * exists to clear, so it carries the outline; the states in between are the
 * work going as it should; the two endings recede.
 */
const FAULT_STATUS: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  open: { weight: "outline" },
  assigned: { weight: "silent" },
  on_site: { weight: "outline", icon: MapPin },
  resolved: { weight: "outline", icon: Check },
  closed: { weight: "recessed" },
  cancelled: { weight: "recessed" },
};

export function FaultStatusChip({ value }: { value: string }) {
  return <EnumChip namespace="fault.status" value={value} map={FAULT_STATUS} />;
}

/**
 * An invoice draft's state. A draft is the system's suggestion, not yet an
 * invoice, so it carries the dashed "assigned by the system" frame; issued is
 * the expected state and stays plain; paid earns a tick; cancelled recedes.
 */
const INVOICE_STATUS: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  draft: { weight: "dashed" },
  issued: { weight: "silent" },
  paid: { weight: "outline", icon: Check },
  cancelled: { weight: "recessed" },
};

export function InvoiceStatusChip({ value }: { value: string }) {
  return <EnumChip namespace="billing.status" value={value} map={INVOICE_STATUS} />;
}

/**
 * Where a monthly report got to. Sent is what was meant to happen and earns a
 * tick; "not enabled" is the firm's own choice and recedes; pending is the
 * system's and is dashed; no recipient and failed are the office's work, so
 * they carry the warning — never ink, because pressing "send" undoes either.
 */
const REPORT_DELIVERY: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  pending: { weight: "dashed" },
  sent: { weight: "outline", icon: Check },
  not_enabled: { weight: "recessed" },
  no_recipient: { weight: "outline", icon: TriangleAlert },
  failed: { weight: "outline", icon: TriangleAlert },
};

export function ReportDeliveryChip({ value }: { value: string }) {
  return <EnumChip namespace="report.delivery" value={value} map={REPORT_DELIVERY} />;
}

export function ChecklistResultChip({ value }: { value: string }) {
  return <EnumChip namespace="visit.checklistResult" value={value} map={CHECKLIST_RESULT} />;
}

/**
 * Roles carry no colour and no weight between them: all five are outlined.
 * The owner used to be filled, but the filled weight means "cannot be undone"
 * and a role is not a state of anything; tinting one would also imply a
 * permission hierarchy that does not exist, since the roles overlap rather
 * than nest.
 */
export function RoleChip({ value }: { value: string }) {
  if (isUnknownEnum("user.role", value)) return <UnknownEnumChip value={value} />;
  return (
    <StatusChip weight="outline">
      {enumLabel("user.role", value)}
    </StatusChip>
  );
}

/**
 * The API may add enum values before this client ships a translation. The
 * fallback shows the raw code in mono inside a dashed frame with a question
 * mark — deliberately *not* in the error colour. There is nothing the user can
 * do about it, so alarming them would be noise. The visual language says
 * "not broken, just untranslated".
 */
export function UnknownEnumChip({ value }: { value: string }) {
  const { t } = useTranslation();
  return (
    <span
      title={t("common.untranslatedValue")}
      className="inline-flex items-center gap-1 rounded-sm border border-dashed border-border-strong px-2 py-0.5 font-mono text-help text-muted-foreground whitespace-nowrap"
    >
      <CircleHelp className="size-3 shrink-0" aria-hidden="true" />
      {value}
    </span>
  );
}

/**
 * A repair quote's state. A draft is still the firm's; sent waits on the
 * customer and is outlined; approved earns a tick; rejected is final (ink);
 * cancelled recedes.
 */
const QUOTE_STATUS: Record<string, { weight: ChipWeight; icon?: typeof Pause }> = {
  draft: { weight: "dashed" },
  sent: { weight: "outline" },
  approved: { weight: "outline", icon: Check },
  rejected: { weight: "ink" },
  cancelled: { weight: "recessed" },
};

export function QuoteStatusChip({ value }: { value: string }) {
  return <EnumChip namespace="quote.status" value={value} map={QUOTE_STATUS} />;
}
