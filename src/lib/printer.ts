/**
 * F2: the phone's pocket printer, over Web Bluetooth (Android Chrome).
 *
 * A per-device setting, kept in this browser: the paper width and the
 * printer's name. The connection itself is not kept: a browser forgets it on
 * reload, so each print asks the paired printer again (Chrome then reconnects
 * without a picker when the site was granted it before).
 *
 * Where there is no Web Bluetooth — every iPhone browser, desktop Safari and
 * Firefox — `canPrintDirectly()` is false and the slip opens as a page the
 * size of the roll instead.
 */
import type { PaperWidth } from "@/lib/escpos";

/** The services cheap ESC/POS printers expose their write characteristic on. */
const SERVICES = [
  0x18f0,
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  0xff00,
  0xffe0,
] as const;

const SETTINGS_KEY = "shiftlush.printer";
/** BLE writes are small; most printers take 20 bytes, many more. 180 with pauses is safe. */
const CHUNK = 180;

export interface PrinterSettings {
  width: PaperWidth;
  /** The last printer chosen here, shown so the technician knows which one it is. */
  name: string | null;
}

const DEFAULTS: PrinterSettings = { width: 58, name: null };

export function readPrinterSettings(): PrinterSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<PrinterSettings> | null;
    return {
      width: stored?.width === 80 ? 80 : 58,
      name: typeof stored?.name === "string" ? stored.name : null,
    };
  } catch {
    return DEFAULTS;
  }
}

export function savePrinterSettings(settings: PrinterSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// The slice of Web Bluetooth used here; the DOM library does not type it.
interface Characteristic {
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse(value: BufferSource): Promise<void>;
  writeValueWithoutResponse(value: BufferSource): Promise<void>;
}
interface Service {
  getCharacteristics(): Promise<Characteristic[]>;
}
interface Server {
  connected: boolean;
  getPrimaryServices(): Promise<Service[]>;
  disconnect(): void;
}
interface Device {
  name?: string;
  gatt?: { connect(): Promise<Server> };
}
interface Bluetooth {
  requestDevice(options: {
    acceptAllDevices: boolean;
    optionalServices: readonly (number | string)[];
  }): Promise<Device>;
  getDevices?: () => Promise<Device[]>;
}

function bluetooth(): Bluetooth | null {
  const nav = typeof navigator === "undefined" ? null : (navigator as Navigator & { bluetooth?: Bluetooth });
  return nav?.bluetooth ?? null;
}

export function canPrintDirectly(): boolean {
  return bluetooth() !== null;
}

let device: Device | null = null;

/** Asks the person to pick the printer; remembers its name for the settings. */
export async function choosePrinter(): Promise<string> {
  const api = bluetooth();
  if (!api) throw new Error("bluetooth-unavailable");
  device = await api.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
  const name = device.name ?? "";
  savePrinterSettings({ ...readPrinterSettings(), name });
  return name;
}

async function knownDevice(): Promise<Device> {
  if (device) return device;
  const api = bluetooth();
  if (!api) throw new Error("bluetooth-unavailable");
  const { name } = readPrinterSettings();
  const granted = (await api.getDevices?.()) ?? [];
  const match = granted.find((one) => one.name === name) ?? granted[0];
  if (match) {
    device = match;
    return match;
  }
  await choosePrinter();
  return device as unknown as Device;
}

async function writable(server: Server): Promise<Characteristic> {
  for (const service of await server.getPrimaryServices()) {
    for (const characteristic of await service.getCharacteristics()) {
      if (characteristic.properties.writeWithoutResponse || characteristic.properties.write) {
        return characteristic;
      }
    }
  }
  throw new Error("printer-not-writable");
}

/** Sends the bytes to the paired printer, in chunks the link can take. */
export async function printBytes(bytes: Uint8Array): Promise<void> {
  const chosen = await knownDevice();
  if (!chosen.gatt) throw new Error("printer-not-writable");
  const server = await chosen.gatt.connect();
  try {
    const target = await writable(server);
    for (let start = 0; start < bytes.length; start += CHUNK) {
      const chunk = bytes.slice(start, start + CHUNK);
      if (target.properties.writeWithoutResponse) {
        await target.writeValueWithoutResponse(chunk);
        await new Promise((resolve) => setTimeout(resolve, 20));
      } else {
        await target.writeValueWithResponse(chunk);
      }
    }
  } finally {
    server.disconnect();
  }
}
