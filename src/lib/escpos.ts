/**
 * F2: a small ESC/POS writer for 58 and 80 mm pocket printers.
 *
 * Text goes out in code page PC857 (Turkish), selected with `ESC t 13`, the
 * number Epson and most clones give it. Characters the page has no byte for
 * print as "?". QR codes use the printer's own `GS ( k` model 2 symbol, so no
 * image is rasterised on the phone.
 *
 * Pure: it builds bytes and never touches a device, so the unit suite reads
 * exactly what a printer would receive.
 */

export type PaperWidth = 58 | 80;

/** Characters per line in font A at normal size. */
export function columnsFor(width: PaperWidth): number {
  return width === 58 ? 32 : 48;
}

/** Unicode -> PC857, for what is not plain ASCII, as code points so the source stays ASCII. */
const PC857: Record<string, number> = Object.fromEntries(
  (
    [
      [0x00c7, 0x80], [0x00fc, 0x81], [0x00e9, 0x82], [0x00e2, 0x83], [0x00e4, 0x84],
      [0x00e0, 0x85], [0x00e5, 0x86], [0x00e7, 0x87], [0x00ea, 0x88], [0x00eb, 0x89],
      [0x00e8, 0x8a], [0x00ef, 0x8b], [0x00ee, 0x8c], [0x0131, 0x8d], [0x00c4, 0x8e],
      [0x00c5, 0x8f], [0x00c9, 0x90], [0x00e6, 0x91], [0x00c6, 0x92], [0x00f4, 0x93],
      [0x00f6, 0x94], [0x00f2, 0x95], [0x00fb, 0x96], [0x00f9, 0x97], [0x0130, 0x98],
      [0x00d6, 0x99], [0x00dc, 0x9a], [0x00f8, 0x9b], [0x00a3, 0x9c], [0x00d8, 0x9d],
      [0x015e, 0x9e], [0x015f, 0x9f], [0x00e1, 0xa0], [0x00ed, 0xa1], [0x00f3, 0xa2],
      [0x00fa, 0xa3], [0x00f1, 0xa4], [0x00d1, 0xa5], [0x011e, 0xa6], [0x011f, 0xa7],
      [0x00c2, 0xb6], [0x00c0, 0xb7], [0x00ce, 0xd7], [0x00d4, 0xe2], [0x00db, 0xea],
      [0x20ac, 0xd5],
    ] as const
  ).map(([unicode, byte]) => [String.fromCodePoint(unicode), byte]),
);

/** One string in PC857. A line break or tab becomes a space: lines are the writer's. */
export function encode857(text: string): number[] {
  const out: number[] = [];
  // The lira sign has no byte in PC857, and Intl puts non-breaking spaces in
  // money; both would print as "?".
  const plain = text.normalize("NFC").replace(/\u20ba/g, "TL").replace(/[\u00a0\u202f]/g, " ");
  for (const char of plain) {
    const code = char.codePointAt(0) ?? 0x3f;
    if (code === 0x0a || code === 0x0d || code === 0x09) out.push(0x20);
    else if (code >= 0x20 && code < 0x7f) out.push(code);
    else out.push(PC857[char] ?? 0x3f);
  }
  return out;
}

/** Word wrap to `columns`; a word longer than a line is cut. */
export function wrap(text: string, columns: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      let rest = word;
      while (rest.length > columns) {
        if (line) {
          lines.push(line);
          line = "";
        }
        lines.push(rest.slice(0, columns));
        rest = rest.slice(columns);
      }
      if (!rest) continue;
      if (!line) line = rest;
      else if (line.length + 1 + rest.length <= columns) line += ` ${rest}`;
      else {
        lines.push(line);
        line = rest;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** A label on the left and a value on the right of one line, the value wrapping below if long. */
export function pair(label: string, value: string, columns: number): string[] {
  if (label.length + 1 + value.length <= columns) {
    return [label + " ".repeat(columns - label.length - value.length) + value];
  }
  return [label, ...wrap(value, columns).map((line) => " ".repeat(Math.max(0, columns - line.length)) + line)];
}

const ESC = 0x1b;
const GS = 0x1d;

export class EscPos {
  private bytes: number[] = [];
  readonly columns: number;

  constructor(readonly width: PaperWidth) {
    this.columns = columnsFor(width);
    // Initialise, then PC857.
    this.bytes.push(ESC, 0x40, ESC, 0x74, 13);
  }

  align(where: "left" | "center" | "right"): this {
    this.bytes.push(ESC, 0x61, where === "left" ? 0 : where === "center" ? 1 : 2);
    return this;
  }

  bold(on: boolean): this {
    this.bytes.push(ESC, 0x45, on ? 1 : 0);
    return this;
  }

  /** 1 or 2 times wide and high. Double width halves the columns. */
  size(times: 1 | 2): this {
    this.bytes.push(GS, 0x21, times === 2 ? 0x11 : 0x00);
    return this;
  }

  /** Text, wrapped to the line at the current size. */
  text(value: string, columns = this.columns): this {
    for (const line of wrap(value, columns)) this.line(line);
    return this;
  }

  /** One line as it is: the caller fitted it. */
  line(value = ""): this {
    this.bytes.push(...encode857(value), 0x0a);
    return this;
  }

  pair(label: string, value: string): this {
    for (const line of pair(label, value, this.columns)) this.line(line);
    return this;
  }

  rule(): this {
    return this.line("-".repeat(this.columns));
  }

  /** A model 2 QR of `data` (ASCII: a URL), module size 1-16. */
  qr(data: string, moduleSize = 6): this {
    const payload = encode857(data);
    const length = payload.length + 3;
    this.bytes.push(
      GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0x00, // model 2
      GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, moduleSize, // module size
      GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31, // error correction M
      GS, 0x28, 0x6b, length & 0xff, length >> 8, 0x31, 0x50, 0x30, ...payload, // store
      GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30, // print
      0x0a,
    );
    return this;
  }

  feed(lines = 3): this {
    this.bytes.push(ESC, 0x64, lines);
    return this;
  }

  /** Feed past the tear bar and cut where there is a cutter; harmless where there is none. */
  cut(): this {
    this.feed(3);
    this.bytes.push(GS, 0x56, 0x42, 0x00);
    return this;
  }

  build(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}
