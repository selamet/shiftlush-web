/**
 * F2: printing one slip — to the pocket printer where the browser can reach
 * one, otherwise as a page the width of the roll.
 */
import { qrSvg } from "@/api/document-queries";
import { canPrintDirectly, printBytes, readPrinterSettings } from "@/lib/printer";
import { toEscPos, toHtml, type Slip } from "@/lib/slip";

/**
 * Opens the page fallback's window now, while the click still counts as the
 * person's: a window opened after an await is a pop-up the browser blocks.
 */
export function openPrintWindow(waiting: string): Window | null {
  if (canPrintDirectly()) return null;
  const opened = window.open("", "_blank");
  opened?.document.write(`<p style="font-family:sans-serif">${waiting}</p>`);
  return opened;
}

export async function printSlip(slip: Slip, target: Window | null): Promise<"printer" | "page"> {
  const { width } = readPrinterSettings();
  if (canPrintDirectly()) {
    await printBytes(toEscPos(slip, width));
    return "printer";
  }
  const svgs = new Map<string, string>();
  for (const block of slip.blocks) {
    if (block.kind === "qr" && !svgs.has(block.data)) svgs.set(block.data, (await qrSvg(block.data)).svg);
  }
  const html = toHtml(slip, width, (data) => svgs.get(data) ?? "");
  const page = target ?? window.open("", "_blank");
  if (!page) throw new Error("popup-blocked");
  page.document.open();
  page.document.write(html);
  page.document.close();
  page.focus();
  page.print();
  return "page";
}
