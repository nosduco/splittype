import { XzReadableStream } from 'xz-decompress';
import { inferKeyPos } from './infer';
import { parseKle, type VialDefinition } from './kle';
import type { KeymapData } from './keymap';
import { lotusProfile, rowsFromLetters, type BoardProfile, type ProfileKey } from './profile';
import { viaDevice, type ViaDevice } from './via';
import { DEVICE_FILTER, HidTimeout, isBoard, readKeymap, webHidAvailable, withBoard, type ViaClient } from './webhid';

export type VialErrorKind = 'via-only' | 'too-old' | 'bad-size' | 'bad-definition' | 'timeout';

export class VialError extends Error {
  kind: VialErrorKind;
  constructor(kind: VialErrorKind, message: string) {
    super(message);
    this.name = 'VialError';
    this.kind = kind;
  }
}

/** Real definitions are a few KB compressed; anything near these caps is not a keyboard. */
export const MAX_COMPRESSED = 64 * 1024;
export const MAX_DEFINITION = 1024 * 1024;
/** Protocol 6 and up use today's keycodes; older boards would decode wrong. */
const MIN_PROTOCOL = 6;
/** Vial is at protocol 6; a number this large is not a keyboard id. */
const MAX_PROTOCOL = 255;
const RETRY_PAUSE_MS = 100;
/** Vial matrices are well under this; a bigger one would mean minutes of keymap reads. */
const MAX_MATRIX = 32;
const MAX_NAME = 40;
const PAGE = 32;

const CMD_KEYBOARD_ID = [0xfe, 0x00];
const CMD_SIZE = [0xfe, 0x01];
const pageCmd = (page: number) => [0xfe, 0x02, page & 0xff, (page >> 8) & 0xff, (page >> 16) & 0xff, (page >>> 24) & 0xff];

const u32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(at, true);
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

/** A failure that a second read might fix: a stray reply from another app, a garbled page. */
class Unreadable extends Error {}

async function ask(client: ViaClient, cmd: number[]): Promise<Uint8Array> {
  try {
    return await client.request(cmd);
  } catch (err) {
    if (err instanceof HidTimeout) throw new VialError('timeout', 'The board stopped answering while it was being read.');
    throw err;
  }
}

async function unpack(xz: Uint8Array): Promise<string> {
  const input = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(xz);
      c.close();
    },
  });
  const reader = new XzReadableStream(input).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_DEFINITION) {
        void reader.cancel().catch(() => undefined);
        throw new Unreadable('definition too large');
      }
      chunks.push(value);
    }
  } catch (err) {
    throw err instanceof Unreadable ? err : new Unreadable(String(err));
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return new TextDecoder().decode(out);
}

function parse(text: string): VialDefinition {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Unreadable('not JSON');
  }
  const def = d as { name?: unknown; matrix?: { rows?: unknown; cols?: unknown }; layouts?: { keymap?: unknown; labels?: unknown } };
  const size = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_MATRIX;
  if (!size(def?.matrix?.rows) || !size(def.matrix!.cols) || !Array.isArray(def.layouts?.keymap)) {
    throw new Unreadable('missing or implausible matrix or keymap');
  }
  const labels = Array.isArray(def.layouts.labels) ? def.layouts.labels : [];
  const name = typeof def.name === 'string' && def.name.trim() ? def.name.trim().slice(0, MAX_NAME) : undefined;
  const out: VialDefinition = { ...(d as VialDefinition), name, layouts: { ...(d as VialDefinition).layouts, labels } };
  if (name === undefined) delete out.name;
  let keys = 0;
  try {
    keys = parseKle(out, 0).keys.length;
  } catch {
    throw new Unreadable('layout does not parse');
  }
  if (keys === 0) throw new Unreadable('layout has no keys');
  return out;
}

async function readOnce(client: ViaClient): Promise<VialDefinition> {
  const size = u32(await ask(client, CMD_SIZE), 0);
  if (size < 1 || size > MAX_COMPRESSED) throw new VialError('bad-size', `The board reported a definition of ${size} bytes.`);
  const xz = new Uint8Array(Math.ceil(size / PAGE) * PAGE);
  for (let page = 0; page * PAGE < size; page++) xz.set((await ask(client, pageCmd(page))).slice(0, PAGE), page * PAGE);
  return parse(await unpack(xz.slice(0, size)));
}

/**
 * Reads the board's own layout definition with Vial's read-only commands. Nothing is written.
 * A garbled definition is read once more before giving up.
 */
export async function readVialDefinition(client: ViaClient): Promise<{ protocol: number; uid: string; definition: VialDefinition }> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await readAll(client);
    } catch (err) {
      // a timeout means the board is gone; anything else may be another app's reply landing in ours
      const retryable = err instanceof Unreadable || (err instanceof VialError && err.kind !== 'timeout');
      if (!retryable) throw err;
      if (attempt >= 1) throw err instanceof Unreadable ? new VialError('bad-definition', 'The board sent a layout that could not be read.') : err;
      // replies still on their way arrive while nothing listens, so the next read starts in step
      await new Promise((r) => setTimeout(r, RETRY_PAUSE_MS));
    }
  }
}

async function readAll(client: ViaClient): Promise<{ protocol: number; uid: string; definition: VialDefinition }> {
  const id = await ask(client, CMD_KEYBOARD_ID);
  if (id[0] === 0xff) throw new VialError('via-only', 'This board uses VIA, not Vial. Set it up by shape instead.');
  const protocol = u32(id, 0);
  if (protocol > MAX_PROTOCOL) throw new Unreadable(`implausible protocol ${protocol}`);
  if (protocol < MIN_PROTOCOL) throw new VialError('too-old', "This board's firmware is too old for auto-detect. Set it up by shape instead.");
  return { protocol, uid: hex(id.slice(4, 12)), definition: await readOnce(client) };
}

/** Everything one connect learns about a Vial board. */
export interface VialRead {
  vendorId: number;
  productId: number;
  uid: string;
  definition: VialDefinition;
  keymap: KeymapData;
}

export { LINUX_OPEN_FAILED } from './webhid';

const inFlight = new WeakMap<HIDDevice, Promise<VialRead>>();

/** Definition, then keymap, in one device session. Concurrent callers on one device share the read. */
function readBoard(device: HIDDevice): Promise<VialRead> {
  const running = inFlight.get(device);
  if (running) return running;
  const read = withBoard(device, (client: ViaClient) => readFromClient(device, client)).finally(() => inFlight.delete(device));
  inFlight.set(device, read);
  return read;
}

async function readFromClient(device: HIDDevice, client: ViaClient): Promise<VialRead> {
  const { uid, definition } = await readVialDefinition(client);
  const keymap = await readKeymap(client, definition.matrix.rows, definition.matrix.cols);
  return { vendorId: device.vendorId, productId: device.productId, uid, definition, keymap };
}

/** A Vial board read whole, or a VIA board whose layout must come from QMK's catalog. */
export type ConnectResult = { kind: 'vial'; read: VialRead } | { kind: 'via'; device: ViaDevice };

/**
 * Shows Chrome's device picker for any VIA or Vial board. A Vial board is read; a VIA board is
 * returned unread, since its keymap read needs the matrix size from the catalog. `forceVia` (dev
 * only) treats any board as VIA, to test that path on a Vial board.
 */
export async function connectAnyBoard(opts: { forceVia?: boolean } = {}): Promise<ConnectResult> {
  if (!webHidAvailable()) throw new Error('WebHID is not available in this browser');
  const devices = await navigator.hid.requestDevice({ filters: [DEVICE_FILTER] });
  const device = devices.find(isBoard);
  if (!device) throw new Error('No board selected');
  if (opts.forceVia) return { kind: 'via', device: viaDevice(device) };
  try {
    return { kind: 'vial', read: await readBoard(device) };
  } catch (err) {
    if (err instanceof VialError && err.kind === 'via-only') return { kind: 'via', device: viaDevice(device) };
    throw err;
  }
}

/**
 * Reads the profile's own board if the browser already granted it: same vendor and product, and
 * the same keyboard UID when the profile has one. Other boards are never opened. Null when absent.
 */
export async function reconnectProfileBoard(p: BoardProfile): Promise<VialRead | null> {
  const want = p.vial;
  if (!want || !webHidAvailable()) return null;
  const candidates = (await navigator.hid.getDevices()).filter(
    (d) => isBoard(d) && d.vendorId === want.vendorId && d.productId === want.productId,
  );
  for (const device of candidates) {
    const read = await readBoard(device);
    if (!want.uid || read.uid === want.uid) return read;
  }
  return null;
}

const idSet = (ids: string[]) => JSON.stringify([...ids].sort());

/**
 * A board profile from a Vial read. A Lotus saved before setup existed keeps its own key map and gains the UID.
 * Reading the same board again (same UID) keeps the person's finger edits by key id.
 */
export function profileFromVial(read: VialRead, previous: BoardProfile | null, layoutTrusted: boolean): BoardProfile {
  const options = read.keymap.layoutOptions;
  const { keys: phys, encoders } = parseKle(read.definition, options);
  const vial = { vendorId: read.vendorId, productId: read.productId, uid: read.uid, definition: read.definition, layoutOptions: options };

  const prevVial = previous?.vial;
  if (
    previous?.source === 'lotus' &&
    prevVial &&
    prevVial.vendorId === read.vendorId &&
    prevVial.productId === read.productId &&
    idSet(phys.map((k) => k.id)) === idSet(parseKle(prevVial.definition, options).keys.map((k) => k.id))
  ) {
    const fresh = lotusProfile(read.keymap, read.definition);
    return { ...fresh, id: previous.id, name: previous.name, layoutTrusted, vial };
  }

  const inferred = inferKeyPos(phys, read.definition.matrix.rows);
  const sameBoard = !!prevVial?.uid && prevVial.uid === read.uid;
  const before = new Map(sameBoard ? previous!.keys.map((k) => [k.id, k]) : []);
  const drawn: ProfileKey[] = phys.map((ph) => {
    const pos = inferred.get(ph.id)!;
    const [r, c] = ph.id.split(',').map(Number);
    return {
      id: ph.id,
      ...pos,
      cx: ph.cx,
      cy: ph.cy,
      w: ph.w,
      h: ph.h,
      rotation: ph.rotation,
      layers: read.keymap.layers.map((layer) => layer[r]?.[c] ?? 0),
    };
  });
  // a finger the person chose at setup stays, unless the key has since turned out to be a thumb key, or not one
  const keys = rowsFromLetters(drawn).map((k) => {
    const old = before.get(k.id);
    return old && (old.row === 'thumb') === (k.row === 'thumb') ? { ...k, finger: old.finger } : k;
  });
  return {
    id: sameBoard ? previous!.id : `vial-${read.uid}`,
    name: read.definition.name || 'Vial board',
    source: 'vial',
    keys,
    encoders,
    layoutTrusted,
    vial,
  };
}

interface KeyboardLayoutApi {
  getLayoutMap(): Promise<Map<string, string>>;
}

/** False when the OS keyboard layout does not type US letters. Browsers without the API pass. */
export async function osLayoutTrusted(): Promise<boolean> {
  const kb = (typeof navigator !== 'undefined' ? (navigator as { keyboard?: KeyboardLayoutApi }).keyboard : undefined) ?? null;
  if (!kb?.getLayoutMap) return true;
  try {
    const map = await kb.getLayoutMap();
    return [...'abcdefghijklmnopqrstuvwxyz'].every((c) => {
      const got = map.get(`Key${c.toUpperCase()}`);
      return got === undefined || got.toLowerCase() === c;
    });
  } catch {
    return true;
  }
}
