/**
 * F2: a printed slip, described once and drawn two ways — as ESC/POS bytes for
 * a Bluetooth pocket printer, and as a page sized to the paper roll for a
 * phone that cannot reach one (every iPhone: no browser there has Web
 * Bluetooth). Both come from the same blocks, so they say the same thing.
 */
import { EscPos, type PaperWidth } from "@/lib/escpos";

export type SlipBlock =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "text"; text: string }
  | { kind: "small"; text: string }
  | { kind: "pair"; label: string; value: string }
  | { kind: "rule" }
  | { kind: "qr"; data: string; caption?: string };

export interface Slip {
  /** The window title of the page version, and the file name a share sheet offers. */
  name: string;
  blocks: SlipBlock[];
}

export function toEscPos(slip: Slip, width: PaperWidth): Uint8Array {
  const out = new EscPos(width);
  for (const block of slip.blocks) {
    switch (block.kind) {
      case "title":
        out.align("center").bold(true).size(2).text(block.text, Math.floor(out.columns / 2));
        out.size(1).bold(false).align("left");
        break;
      case "heading":
        out.bold(true).text(block.text).bold(false);
        break;
      case "text":
      case "small":
        out.text(block.text);
        break;
      case "pair":
        out.pair(block.label, block.value);
        break;
      case "rule":
        out.rule();
        break;
      case "qr":
        out.align("center").qr(block.data);
        if (block.caption) out.text(block.caption);
        out.align("left");
        break;
    }
  }
  return out.cut().build();
}

function escape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * The slip as a page the size of the roll, for the browser's print dialog or a
 * printer vendor's app. `qrSvg` draws a QR as inline SVG markup.
 */
export function toHtml(slip: Slip, width: PaperWidth, qrSvg: (data: string) => string): string {
  const body = slip.blocks
    .map((block) => {
      switch (block.kind) {
        case "title":
          return `<h1>${escape(block.text)}</h1>`;
        case "heading":
          return `<h2>${escape(block.text)}</h2>`;
        case "text":
          return `<p>${escape(block.text)}</p>`;
        case "small":
          return `<p class="small">${escape(block.text)}</p>`;
        case "pair":
          return `<div class="pair"><span>${escape(block.label)}</span><span>${escape(block.value)}</span></div>`;
        case "rule":
          return "<hr>";
        case "qr":
          return `<div class="qr">${qrSvg(block.data)}${block.caption ? `<p class="small">${escape(block.caption)}</p>` : ""}</div>`;
      }
    })
    .join("\n");
  const page = width === 58 ? "58mm" : "80mm";
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${escape(slip.name)}</title>
<style>
@page { size: ${page} auto; margin: 2mm; }
body { width: calc(${page} - 4mm); margin: 0 auto; font: 11px/1.35 "DejaVu Sans Mono", ui-monospace, monospace; color: #000; }
h1 { font-size: 15px; text-align: center; margin: 0 0 4px; }
h2 { font-size: 11px; margin: 6px 0 2px; }
p { margin: 0 0 2px; white-space: pre-wrap; overflow-wrap: anywhere; }
.small { font-size: 9px; }
.pair { display: flex; justify-content: space-between; gap: 6px; }
.pair span:last-child { text-align: right; }
hr { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
.qr { text-align: center; margin: 4px 0; }
.qr svg { width: 70%; height: auto; }
</style></head><body>
${body}
</body></html>`;
}
