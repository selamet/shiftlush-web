import { useState } from "react";
import { useTranslation } from "react-i18next";
import { HandCoins } from "lucide-react";
import { canCollectInField } from "@/lib/ledger";
import { useSession } from "@/lib/session";
import { FieldCollectionDialog } from "@/components/ledger/FieldCollectionDialog";
import { Button } from "@/components/ui/button";

/** "Tahsilat al" on a visit or a fault, for whoever may collect in the field (F1). */
export function FieldCollectButton({
  customer,
  visit,
  fault,
  label,
}: {
  customer: { id: string; name: string };
  visit?: string;
  fault?: string;
  label?: string;
}) {
  const { t } = useTranslation();
  const { role } = useSession();
  const [open, setOpen] = useState(false);
  if (!canCollectInField(role)) return null;
  return (
    <>
      <Button size="sm" variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        <HandCoins aria-hidden="true" />
        {t("ledger.actions.collection")}
      </Button>
      {open && (
        <FieldCollectionDialog customer={customer} visit={visit} fault={fault} label={label} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
