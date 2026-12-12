import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, CircleX, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast, useToasts, type ToastRecord, type ToastTone } from "@/lib/toast";

/** Matches `toast-out` in globals.css: the box is removed once it has left. */
const EXIT_MS = 180;

const toneIcon: Record<ToastTone, React.ComponentType<{ className?: string }>> = {
  success: CheckCircle2,
  info: Info,
  warning: TriangleAlert,
  error: CircleX,
};

const toneInk: Record<ToastTone, string> = {
  success: "text-success",
  info: "text-info",
  warning: "text-warning",
  error: "text-destructive",
};

const toneWash: Record<ToastTone, string> = {
  success: "bg-success-bg",
  info: "bg-info-bg",
  warning: "bg-warning-bg",
  error: "bg-destructive-bg",
};

const toneBar: Record<ToastTone, string> = {
  success: "bg-success",
  info: "bg-info",
  warning: "bg-warning",
  error: "bg-destructive",
};

function ToastItem({ record }: { record: ToastRecord }) {
  const { t } = useTranslation();
  const [held, setHeld] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const Icon = toneIcon[record.tone];

  // The clock stops while the pointer or focus is on the box: a notice that
  // vanishes while it is being read, or as the hand reaches its button, is
  // worse than one that never showed. `revision` restarts it when the same
  // notice is raised again.
  useEffect(() => {
    if (held || leaving) return;
    const timer = setTimeout(() => setLeaving(true), record.duration);
    return () => clearTimeout(timer);
  }, [held, leaving, record.duration, record.revision]);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => toast.dismiss(record.id), EXIT_MS);
    return () => clearTimeout(timer);
  }, [leaving, record.id]);

  return (
    <li
      // An error interrupts; everything else waits its turn.
      role={record.tone === "error" ? "alert" : "status"}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={cn(
        "pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-lg border border-border bg-card p-3 pr-2 shadow-lg",
        leaving ? "animate-toast-out" : "animate-toast-in",
      )}
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          toneWash[record.tone],
          toneInk[record.tone],
        )}
      >
        <Icon className="size-4" aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1 py-1">
        <p className="text-body font-medium text-foreground [overflow-wrap:anywhere]">
          {record.title}
        </p>
        {record.description && (
          <p className="mt-0.5 text-help text-muted-foreground [overflow-wrap:anywhere]">
            {record.description}
          </p>
        )}
        {record.action && (
          <button
            type="button"
            className="mt-2 rounded-xs text-label text-primary hover:underline focus-ring"
            onClick={() => {
              record.action?.onClick();
              setLeaving(true);
            }}
          >
            {record.action.label}
          </button>
        )}
      </div>

      <button
        type="button"
        aria-label={t("common.close")}
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-subtle hover:bg-muted hover:text-foreground focus-ring"
        onClick={() => setLeaving(true)}
      >
        <X className="size-4" aria-hidden="true" />
      </button>

      {/* How long is left. Keyed on the revision so it starts over with the
          clock; paused with it, so the two never disagree. */}
      <span
        key={record.revision}
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 bottom-0 h-0.5 origin-left animate-toast-clock opacity-60",
          toneBar[record.tone],
        )}
        style={{
          animationDuration: `${record.duration}ms`,
          animationPlayState: held || leaving ? "paused" : "running",
        }}
      />
    </li>
  );
}

/**
 * The stack of notices, top right; across the top on a phone, where the
 * bottom of the screen belongs to the thumb and the save button.
 *
 * `data-toast-region` is read by the Modal: an open dialog makes everything
 * behind it inert, and a failure raised *by* that dialog must still be
 * dismissible.
 */
export function Toaster() {
  const { t } = useTranslation();
  const records = useToasts();

  return (
    <section
      data-toast-region
      aria-label={t("toast.region")}
      className="pointer-events-none fixed inset-x-3 top-3 z-[60] sm:inset-x-auto sm:right-4 sm:top-4 sm:w-[380px]"
    >
      <ol className="flex flex-col gap-2">
        {records.map((record) => (
          <ToastItem key={record.id} record={record} />
        ))}
      </ol>
    </section>
  );
}
