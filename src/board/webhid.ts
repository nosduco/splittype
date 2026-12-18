import type { KeymapData } from './keymap';

/**
 * Read-only VIA/Vial client. The app never writes to the keyboard: `request` is the only
 * function that sends a report, and it refuses every command except these reads.
 */
export const DEVICE_FILTER = { vendorId: 0xfeed, productId: 0x23b0, usagePage: 0xff60, usage: 0x61 };

const REPORT_SIZE = 32;
const CMD_GET_LAYOUT_OPTIONS = [0x02, 0x02];
const CMD_LAYER_COUNT = 0x11;
const CMD_KEYMAP_BUFFER = 0x12;
const MAX_CHUNK = 28;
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
      this.device.sendReport(0, data).catch((err: unknown) => {
        done();
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  }
}

export async function readKeymap(client: ViaClient, rows = 10, cols = 6): Promise<KeymapData> {
  const opts = await client.request(CMD_GET_LAYOUT_OPTIONS);
  const layoutOptions = new DataView(opts.buffer, opts.byteOffset).getUint32(2);
  const layerCount = (await client.request([CMD_LAYER_COUNT]))[1];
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
  return { rows, cols, layoutOptions, layers };
}

function isBoard(d: HIDDevice): boolean {
  return (
    d.vendorId === DEVICE_FILTER.vendorId &&
    d.productId === DEVICE_FILTER.productId &&
    d.collections.some((c) => c.usagePage === DEVICE_FILTER.usagePage && c.usage === DEVICE_FILTER.usage)
  );
}

const inFlight = new WeakMap<HIDDevice, Promise<KeymapData>>();

/** One read per device at a time: concurrent callers (StrictMode effects, a Connect click) share it. */
function readFrom(device: HIDDevice): Promise<KeymapData> {
  const running = inFlight.get(device);
  if (running) return running;
  const read = readSession(device).finally(() => inFlight.delete(device));
  inFlight.set(device, read);
  return read;
}

async function readSession(device: HIDDevice): Promise<KeymapData> {
  const wasOpen = device.opened;
  if (!wasOpen) await device.open();
  try {
    return await readKeymap(new ViaClient(device));
  } finally {
    if (!wasOpen) await device.close().catch(() => undefined);
  }
}

export const webHidAvailable = () => typeof navigator !== 'undefined' && 'hid' in navigator && !!navigator.hid;

/** Asks the browser for the board (shows Chrome's device picker), then reads the keymap. */
export async function connectBoard(): Promise<KeymapData> {
  if (!webHidAvailable()) throw new Error('WebHID is not available in this browser');
  const devices = await navigator.hid.requestDevice({ filters: [DEVICE_FILTER] });
  const device = devices.find(isBoard);
  if (!device) throw new Error('No board selected');
  return readFrom(device);
}

/** Reads from a board the user granted before, without a prompt. Null when there is none. */
export async function reconnectBoard(): Promise<KeymapData | null> {
  if (!webHidAvailable()) return null;
  const device = (await navigator.hid.getDevices()).find(isBoard);
  return device ? readFrom(device) : null;
}
