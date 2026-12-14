import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/errors";
import { addElevators } from "@/api/import-queries";
import { enumLabel } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SearchableSelect } from "@/components/ui/searchable-select";

const DRIVES = ["geared_electric", "gearless_electric", "hydraulic"] as const;
const CATEGORIES = [
  "passenger",
  "freight",
  "passenger_freight",
  "dumbwaiter",
  "accessibility_platform",
  "vehicle",
] as const;

/**
 * "Add N lifts" on a building (F13): numbered names from a pattern, and the
 * fields they share. All of them are added, or none.
 */
export function BulkElevatorsDialog({
  building,
  onClose,
}: {
  building: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [count, setCount] = useState("2");
  const [pattern, setPattern] = useState(t("bulkElevators.defaultPattern"));
  const [start, setStart] = useState("1");
  const [category, setCategory] = useState("");
  const [drive, setDrive] = useState("");
  const [capacity, setCapacity] = useState("");
  const [stops, setStops] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const number = Number(count);
  const valid =
    Number.isInteger(number) &&
    number >= 1 &&
    number <= 50 &&
    pattern.includes("{n}");
  const first = Number(start) || 1;
  const names = valid
    ? [
        pattern.replace("{n}", String(first)),
        number > 1 ? pattern.replace("{n}", String(first + number - 1)) : "",
      ]
        .filter(Boolean)
        .join(" … ")
    : "";

  const save = useMutation({
    mutationFn: () =>
      addElevators(
        {
          building,
          count: number,
          name_pattern: pattern,
          start: first,
          shared: {
            ...(category
              ? { category: category as (typeof CATEGORIES)[number] }
              : {}),
            ...(drive ? { drive_type: drive as (typeof DRIVES)[number] } : {}),
            ...(capacity ? { capacity_kg: Number(capacity) } : {}),
            ...(stops ? { stop_count: Number(stops) } : {}),
          },
        },
        key,
      ),
    onSuccess: async (answer) => {
      toast.success(t("bulkElevators.done", { count: answer.created }));
      await queryClient.invalidateQueries({ queryKey: ["elevators"] });
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error, t)),
  });

  return (
    <Modal
      open
      onClose={onClose}
      label={t("bulkElevators.title")}
      className="max-w-lg"
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) save.mutate();
        }}
      >
        <h2 className="text-cardtitle">{t("bulkElevators.title")}</h2>
        <div className="grid grid-cols-[6rem_1fr_6rem] gap-3">
          <Field label={t("bulkElevators.count")} htmlFor="bulk-count" required>
            <Input
              type="number"
              min={1}
              max={50}
              value={count}
              onChange={(event) => setCount(event.target.value)}
            />
          </Field>
          <Field
            label={t("bulkElevators.pattern")}
            htmlFor="bulk-pattern"
            required
            hint={t("bulkElevators.patternHint")}
          >
            <Input
              value={pattern}
              maxLength={80}
              onChange={(event) => setPattern(event.target.value)}
              invalid={!pattern.includes("{n}")}
            />
          </Field>
          <Field label={t("bulkElevators.start")} htmlFor="bulk-start">
            <Input
              type="number"
              min={0}
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </Field>
        </div>
        {names && (
          <p className="text-help text-muted-foreground">
            {t("bulkElevators.preview", { names })}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("bulkElevators.category")} htmlFor="bulk-category">
            <SearchableSelect
              id="bulk-category"
              value={category}
              onChange={setCategory}
              clearable
              options={CATEGORIES.map((value) => ({
                value,
                label: enumLabel("elevator.category", value),
              }))}
            />
          </Field>
          <Field label={t("bulkElevators.drive")} htmlFor="bulk-drive">
            <SearchableSelect
              id="bulk-drive"
              value={drive}
              onChange={setDrive}
              clearable
              options={DRIVES.map((value) => ({
                value,
                label: enumLabel("elevator.driveType", value),
              }))}
            />
          </Field>
          <Field label={t("bulkElevators.capacity")} htmlFor="bulk-capacity">
            <Input
              type="number"
              min={1}
              value={capacity}
              onChange={(event) => setCapacity(event.target.value)}
            />
          </Field>
          <Field label={t("bulkElevators.stops")} htmlFor="bulk-stops">
            <Input
              type="number"
              min={1}
              value={stops}
              onChange={(event) => setStops(event.target.value)}
            />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={!valid || save.isPending}>
            {t("bulkElevators.submit", { count: valid ? number : 0 })}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
