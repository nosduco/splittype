import { renumberOld } from './keycodes';
import type { KeymapData } from './keymap';

/**
 * Read-only VIA/Vial client. The app never writes to the keyboard: `request` is the only
 * function that sends a report, and it refuses every command except these reads.
 */
/** The raw HID interface every VIA and Vial board exposes. */
export const DEVICE_FILTER = { usagePage: 0xff60, usage: 0x61 };

const REPORT_SIZE = 32;
const CMD_GET_LAYOUT_OPTIONS = [0x02, 0x02];
const CMD_LAYER_COUNT = 0x11;
const CMD_KEYMAP_BUFFER = 0x12;
const MAX_CHUNK = 28;
/** Vial allows at most 32 layers; more would mean a garbled reply and a very long read. */
const MAX_LAYERS = 32;
/** Vial's own command prefix. Only its three reads are allowed: keyboard id, definition size, definition page. */
const CMD_VIAL = 0xfe;
const VIAL_READS = [0x00, 0x01, 0x02];

function allowed(cmd: number[]): boolean {
  return (
    cmd[0] === CMD_LAYER_COUNT ||
    cmd[0] === CMD_KEYMAP_BUFFER ||
    (cmd[0] === 0x02 && cmd[1] === 0x02) ||
    (cmd[0] === CMD_VIAL && VIAL_READS.includes(cmd[1]))
  );
}

export const BOARD_LOST = 'Lost the connection to the board. Plug it in and connect again.';

/** Chrome could not open the device at all (on Linux: no permission without a udev rule). */
export class DeviceOpenError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'DeviceOpenError';
  }
}

export const LINUX_OPEN_FAILED = 'On Linux, Chrome needs permission to read the board. Install the Vial udev rule, then reconnect.';

const onLinux = () => typeof navigator !== 'undefined' && /Linux/.test(navigator.userAgent ?? '') && !/Android/.test(navigator.userAgent ?? '');

/** Like withOpenDevice, but on Linux a device Chrome cannot open says how to fix it (a udev rule). */
export async function withBoard<T>(device: HIDDevice, fn: (client: ViaClient) => Promise<T>): Promise<T> {
  try {
    return await withOpenDevice(device, fn);
  } catch (err) {
    if (err instanceof DeviceOpenError && onLinux()) throw new Error(LINUX_OPEN_FAILED);
    throw err;
  }
}

/** The board sent no answer in time. */
export class HidTimeout extends Error {
  constructor() {
    super('Board did not answer (timeout)');
    this.name = 'HidTimeout';
  }
}

export class ViaClient {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private device: HIDDevice,
    private timeoutMs = 1000,
  ) {}

  /**
   * Sends one read command and resolves with the board's 32-byte answer. Requests run one at a time.
   * Vial replies do not echo the command, so for those the next report is the answer.
   */
  request(cmd: number[]): Promise<Uint8Array> {
    if (!allowed(cmd)) return Promise.reject(new Error(`HID command 0x${(cmd[0] ?? 0).toString(16)} not allowed`));
    const run = () => this.send(cmd);
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private send(cmd: number[]): Promise<Uint8Array> {
    return new Promise<Uint8Array>((resolve, reject) => {
      const data = new Uint8Array(REPORT_SIZE);
      data.set(cmd.slice(0, REPORT_SIZE));
      const done = () => {
        clearTimeout(timer);
        this.device.removeEventListener('inputreport', onReport);
      };
      const onReport = (e: HIDInputReportEvent) => {
        const res = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
        if (cmd[0] !== CMD_VIAL && res[0] !== cmd[0]) return;
        // A keymap reply echoes its offset; one for another offset is stale and must not be used.
        if (cmd[0] === CMD_KEYMAP_BUFFER && (res[1] !== cmd[1] || res[2] !== cmd[2])) return;
        done();
        resolve(res.slice());
      };
      const timer = setTimeout(() => {
        done();
        reject(new HidTimeout());
      }, this.timeoutMs);
      this.device.addEventListener('inputreport', onReport);
      // the device was open, so a failed send means it went away (unplugged, asleep)
      this.device.sendReport(0, data).catch(() => {
        done();
        reject(new Error(BOARD_LOST));
      });
    });
  }
}

export async function readKeymap(client: ViaClient, rows = 10, cols = 6): Promise<KeymapData> {
  const opts = await client.request(CMD_GET_LAYOUT_OPTIONS);
  const layoutOptions = new DataView(opts.buffer, opts.byteOffset).getUint32(2);
  const layerCount = (await client.request([CMD_LAYER_COUNT]))[1];
  if (layerCount > MAX_LAYERS) throw new Error(`The board reported ${layerCount} layers.`);
  const total = layerCount * rows * cols * 2;
  const bytes = new Uint8Array(total);
  for (let off = 0; off < total; off += MAX_CHUNK) {
    const n = Math.min(MAX_CHUNK, total - off);
    const res = await client.request([CMD_KEYMAP_BUFFER, off >> 8, off & 0xff, n]);
    bytes.set(res.slice(4, 4 + n), off);
  }
  const view = new DataView(bytes.buffer);
  const layers = Array.from({ length: layerCount }, (_, l) =>
    Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => view.getUint16(((l * rows + r) * cols + c) * 2)),
    ),
  );
  return { rows, cols, layoutOptions, layers: renumberOld(layers) };
}

export function isBoard(d: HIDDevice): boolean {
  return d.collections.some((c) => c.usagePage === DEVICE_FILTER.usagePage && c.usage === DEVICE_FILTER.usage);
}

/** Opens the device if needed, runs `fn`, and closes it again only if this call opened it. */
export async function withOpenDevice<T>(device: HIDDevice, fn: (client: ViaClient) => Promise<T>): Promise<T> {
  const wasOpen = device.opened;
  if (!wasOpen) {
    try {
      await device.open();
    } catch (err) {
      throw new DeviceOpenError(err);
    }
  }
  try {
    return await fn(new ViaClient(device));
  } finally {
    if (!wasOpen) await device.close().catch(() => undefined);
  }
}

export const webHidAvailable = () => typeof navigator !== 'undefined' && 'hid' in navigator && !!navigator.hid;
