import { XzReadableStream } from 'xz-decompress';
import type { VialDefinition } from './kle';
import { HidTimeout, type ViaClient } from './webhid';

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
  const def = d as { matrix?: { rows?: unknown; cols?: unknown }; layouts?: { keymap?: unknown; labels?: unknown } };
  if (typeof def?.matrix?.rows !== 'number' || typeof def.matrix.cols !== 'number' || !Array.isArray(def.layouts?.keymap)) {
    throw new Unreadable('missing matrix or keymap');
  }
  const labels = Array.isArray(def.layouts.labels) ? def.layouts.labels : [];
  return { ...(d as VialDefinition), layouts: { ...(d as VialDefinition).layouts, labels } };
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
  const id = await ask(client, CMD_KEYBOARD_ID);
  if (id[0] === 0xff) throw new VialError('via-only', 'This board runs VIA, not Vial, so it cannot describe its own layout.');
  const protocol = u32(id, 0);
  if (protocol < MIN_PROTOCOL) throw new VialError('too-old', 'This board runs an old Vial version. Update its firmware, or set it up by hand.');
  const uid = hex(id.slice(4, 12));
  for (let attempt = 0; ; attempt++) {
    try {
      return { protocol, uid, definition: await readOnce(client) };
    } catch (err) {
      if (!(err instanceof Unreadable)) throw err;
      if (attempt >= 1) throw new VialError('bad-definition', 'The board sent a layout that could not be read.');
    }
  }
}
