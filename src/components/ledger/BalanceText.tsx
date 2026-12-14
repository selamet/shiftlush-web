import { useTranslation } from "react-i18next";
import { formatMoney } from "@/lib/format";
import { absAmount, balanceSide } from "@/lib/ledger";
import { cn } from "@/lib/utils";

/**
 * A balance as people read one: the amount without a sign, and the side in
 * words: the party is in debit (owes the firm) or in credit (the firm owes them).
 * A minus sign on a statement is the accountant's convention, not the office's.
 */
export function BalanceText({
  balance,
  currency,
  className,
  large,
}: {
  balance: string;
  currency?: string;
  className?: string;
  large?: boolean;
}) {
  const { t } = useTranslation();
  const side = balanceSide(balance);
  return (
    <span className={cn("tnum whitespace-nowrap", large ? "text-title" : "", className)}>
      {formatMoney(absAmount(balance), currency)}
      {side !== "settled" && (
        <span className={cn("ml-1 text-help", side === "payable" ? "text-warning" : "text-muted-foreground")}>
          {t(`ledger.sideShort.${side}`)}
        </span>
      )}
    </span>
  );
}
