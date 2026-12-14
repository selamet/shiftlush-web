import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { components } from "@/api/generated";
import type { TemplateItem } from "@/api/queries";
import { enumLabel } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";

type DriveType = components["schemas"]["DriveTypeEnum"];
const DRIVE_TYPES: readonly DriveType[] = [
  "geared_electric",
  "gearless_electric",
  "hydraulic",
];

export interface ItemRules {
  category: string;
  requires_note: boolean;
  drive_types: DriveType[];
}

/**
 * F5: one item's area, whether a fault on it needs a note, and which lifts it
 * is for. No drive type ticked means every lift.
 */
export function ItemRulesDialog({
  item,
  areas,
  pending,
  onSave,
  onClose,
}: {
  item: TemplateItem;
  /** Areas already used on the form, offered so the same one is not typed twice. */
  areas: readonly string[];
  pending: boolean;
  onSave: (rules: ItemRules) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState(item.category ?? "");
  const [requiresNote, setRequiresNote] = useState(Boolean(item.requires_note));
  const [driveTypes, setDriveTypes] = useState<DriveType[]>(
    (item.drive_types ?? []) as DriveType[],
  );

  function toggle(value: DriveType, on: boolean) {
    setDriveTypes((current) =>
      on ? [...current, value] : current.filter((one) => one !== value),
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      label={t("formTemplate.rules.title")}
      className="max-w-md"
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSave({
            category: category.trim(),
            requires_note: requiresNote,
            drive_types: driveTypes,
          });
        }}
      >
        <h2 className="text-cardtitle">{t("formTemplate.rules.title")}</h2>
        <p className="text-help text-muted-foreground">{item.label}</p>
        <Field
          label={t("formTemplate.rules.area")}
          htmlFor="item-area"
          hint={t("formTemplate.rules.areaHint")}
        >
          <Input
            id="item-area"
            value={category}
            maxLength={60}
            list="item-areas"
            onChange={(event) => setCategory(event.target.value)}
          />
        </Field>
        <datalist id="item-areas">
          {areas.map((area) => (
            <option key={area} value={area} />
          ))}
        </datalist>
        <label className="flex items-center gap-2 text-body">
          <input
            type="checkbox"
            checked={requiresNote}
            onChange={(event) => setRequiresNote(event.target.checked)}
          />
          {t("formTemplate.rules.requiresNote")}
        </label>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-label">
            {t("formTemplate.rules.driveTypes")}
          </legend>
          {DRIVE_TYPES.map((value) => (
            <label key={value} className="flex items-center gap-2 text-body">
              <input
                type="checkbox"
                checked={driveTypes.includes(value)}
                onChange={(event) => toggle(value, event.target.checked)}
              />
              {enumLabel("elevator.driveType", value)}
            </label>
          ))}
          <p className="text-help text-muted-foreground">
            {t("formTemplate.rules.driveTypesHint")}
          </p>
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={pending}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
