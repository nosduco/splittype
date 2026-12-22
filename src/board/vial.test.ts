import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import crkbdJson from '../test/fixtures/vial-crkbd.json';
import { fixtureDef, fixtureKeymap } from '../test/board';
import { FakeDevice, LOTUS_UID, LOTUS_UID_HEX, LOTUS_XZ, lotusRead } from '../test/fakeHid';
import type { VialDefinition } from './kle';
import type { KeymapData } from './keymap';
import { lotusProfile, type BoardProfile } from './profile';
import {
  connectAnyBoard,
  LINUX_OPEN_FAILED,
  MAX_COMPRESSED,
  osLayoutTrusted,
  profileFromVial,
  readVialDefinition,
  reconnectProfileBoard,
  VialError,
  type VialRead,
} from './vial';
import { BOARD_LOST, readKeymap, ViaClient } from './webhid';

const fixture = (name: string) => new Uint8Array(readFileSync(`src/test/fixtures/${name}`));
const lotusXz = fixture('lotus58-definition.xz');
const lotusJson = JSON.parse(new TextDecoder().decode(fixture('lotus58-definition.json')));
const UID = new Uint8Array([0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0]);

function board(xz: Uint8Array, protocol = 6) {
  const dev = new FakeDevice();
  dev.vial = { protocol, uid: UID, xz };
  return dev;
}
const client = (dev: FakeDevice) => new ViaClient(dev as unknown as HIDDevice, 50);
const pageReads = (dev: FakeDevice) => dev.sent.filter((r) => r[0] === 0xfe && r[1] === 0x02).length;
const sizeReads = (dev: FakeDevice) => dev.sent.filter((r) => r[0] === 0xfe && r[1] === 0x01).length;

async function failure(p: Promise<unknown>): Promise<VialError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(VialError);
  return err as VialError;
}

test('reads and unpacks the Lotus definition', async () => {
  const dev = board(lotusXz);
  const out = await readVialDefinition(client(dev));
  expect(out.definition).toEqual(lotusJson);
  expect(out.protocol).toBe(6);
  expect(out.uid).toBe('123456789abcdef0');
  expect(pageReads(dev)).toBe(Math.ceil(lotusXz.length / 32));
});

test('a VIA board is reported as via-only', async () => {
  const dev = new FakeDevice();
  dev.vial = 'via';
  expect((await failure(readVialDefinition(client(dev)))).kind).toBe('via-only');
});

test('protocol 5 is reported as too-old', async () => {
  expect((await failure(readVialDefinition(client(board(lotusXz, 5))))).kind).toBe('too-old');
});

test('size 0 or over 64 KB is rejected before reading pages', async () => {
  for (const xz of [new Uint8Array(0), new Uint8Array(MAX_COMPRESSED + 1)]) {
    const dev = board(xz);
    expect((await failure(readVialDefinition(client(dev)))).kind).toBe('bad-size');
    expect(pageReads(dev)).toBe(0);
  }
});

test('a corrupt definition is retried once, then reported', async () => {
  const junk = lotusXz.slice();
  junk.fill(0x41, 40, 200);
  const dev = board(junk);
  expect((await failure(readVialDefinition(client(dev)))).kind).toBe('bad-definition');
  expect(sizeReads(dev)).toBe(2);
  expect(pageReads(dev)).toBe(2 * Math.ceil(junk.length / 32));
});

test('valid JSON without a keymap is a bad definition', async () => {
  expect((await failure(readVialDefinition(client(board(fixture('no-keymap.xz')))))).kind).toBe('bad-definition');
});

test('a definition without labels gets an empty list', async () => {
  const { definition } = await readVialDefinition(client(board(fixture('no-labels.xz'))));
  expect(definition.layouts.labels).toEqual([]);
});

test('a matrix too big for a keyboard is a bad definition', async () => {
  expect((await failure(readVialDefinition(client(board(fixture('huge-matrix.xz')))))).kind).toBe('bad-definition');
});

test('a layout with no keys is a bad definition', async () => {
  expect((await failure(readVialDefinition(client(board(fixture('empty-layout.xz')))))).kind).toBe('bad-definition');
});

test('a name that is not text is dropped, a long one is cut', async () => {
  expect((await readVialDefinition(client(board(fixture('odd-name.xz'))))).definition.name).toBeUndefined();
  expect((await readVialDefinition(client(board(fixture('long-name.xz'))))).definition.name).toBe('K'.repeat(40));
});

test('a board reporting more than 32 layers is not read', async () => {
  const dev = new FakeDevice();
  dev.layerCount = 200;
  await expect(readKeymap(client(dev))).rejects.toThrow('The board reported 200 layers.');
  expect(dev.sent.filter((r) => r[0] === 0x12)).toHaveLength(0);
});

test("another app's reply taken as the keyboard id is read again", async () => {
  const dev = board(lotusXz);
  dev.strayBefore = [0x00];
  const out = await readVialDefinition(client(dev));
  expect(out.uid).toBe('123456789abcdef0');
  expect(out.protocol).toBe(6);
  expect(dev.sent.filter((r) => r[0] === 0xfe && r[1] === 0x00)).toHaveLength(2);
});

test("another app's reply taken as the size is read again", async () => {
  const dev = board(lotusXz);
  dev.strayBefore = [0x01];
  expect((await readVialDefinition(client(dev))).definition).toEqual(lotusJson);
  expect(sizeReads(dev)).toBe(2);
});

test('a missing reply mid-read aborts the whole read', async () => {
  const dev = board(lotusXz);
  dev.dropPage = 3;
  expect((await failure(readVialDefinition(client(dev)))).kind).toBe('timeout');
  expect(pageReads(dev)).toBe(4);
});

test('over 1 MB unpacked is rejected', async () => {
  expect((await failure(readVialDefinition(client(board(fixture('big.xz')))))).kind).toBe('bad-definition');
});

const crkbd = crkbdJson as unknown as VialDefinition;
const blankKeymap = (rows: number, cols: number): KeymapData => ({
  rows,
  cols,
  layoutOptions: 0,
  layers: [Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => 0x04 + ((r * cols + c) % 26)))],
});
const crkbdRead = (uid: string): VialRead => ({ vendorId: 0x4653, productId: 0x0001, uid, definition: crkbd, keymap: blankKeymap(8, 6) });

describe('profileFromVial', () => {
  test('any Vial board becomes a profile from its own layout', () => {
    const p = profileFromVial(crkbdRead('aa'), null, true);
    expect(p).toMatchObject({ source: 'vial', name: 'Crkbd', layoutTrusted: true, id: 'vial-aa' });
    expect(p.keys).toHaveLength(42);
    expect(p.keys.find((k) => k.id === '1,1')).toMatchObject({ hand: 'L', row: 'home', finger: 'pinky', layers: [0x04 + 7] });
    expect(p.vial).toMatchObject({ vendorId: 0x4653, productId: 1, uid: 'aa', layoutOptions: 0 });
  });

  test('finger edits survive a reconnect by key id', () => {
    const first = profileFromVial(crkbdRead('aa'), null, true);
    const edited: BoardProfile = { ...first, keys: first.keys.map((k) => (k.id === '1,1' ? { ...k, finger: 'ring' } : k)) };
    const again = profileFromVial(crkbdRead('aa'), edited, true);
    expect(again.keys.find((k) => k.id === '1,1')?.finger).toBe('ring');
    expect(again.id).toBe(edited.id);
  });

  test('a thumb key saved as a letter row by an older version gets its thumb back', () => {
    const read = lotusRead();
    const fresh = profileFromVial({ ...read, uid: 'aa', vendorId: 1 }, null, true);
    const thumb = fresh.keys.find((k) => k.row === 'thumb')!;
    const ring = fresh.keys.find((k) => k.row === 'home' && k.finger === 'ring')!;
    const old = { ...fresh, keys: fresh.keys.map((k) => (k === thumb ? { ...k, row: 'bottom' as const, finger: 'index' as const } : k === ring ? { ...k, finger: 'middle' as const } : k)) };
    const again = profileFromVial({ ...read, uid: 'aa', vendorId: 1 }, old, true);
    const finger = (id: string) => again.keys.find((k) => k.id === id)!.finger;
    expect(finger(thumb.id)).toBe('thumb');
    // a finger the person chose stays
    expect(finger(ring.id)).toBe('middle');
  });

  test('a different uid does not inherit finger edits', () => {
    const first = profileFromVial(crkbdRead('aa'), null, true);
    const edited: BoardProfile = { ...first, keys: first.keys.map((k) => (k.id === '1,1' ? { ...k, finger: 'ring' } : k)) };
    const other = profileFromVial(crkbdRead('bb'), edited, true);
    expect(other.keys.find((k) => k.id === '1,1')?.finger).toBe('pinky');
    expect(other.id).not.toBe(edited.id);
  });

  test('the Lotus profile takes the connected Lotus uid and keeps its keys', () => {
    const lotus = lotusProfile(fixtureKeymap, fixtureDef);
    const p = profileFromVial(lotusRead(), lotus, true);
    expect(p.source).toBe('lotus');
    expect(p.id).toBe('lotus58');
    expect(p.keys).toEqual(lotus.keys);
    expect(p.vial?.uid).toBe(LOTUS_UID_HEX);
  });

  test('a board with the Lotus ids but another layout is not treated as the Lotus', () => {
    const lotus = lotusProfile(fixtureKeymap, fixtureDef);
    const p = profileFromVial({ ...crkbdRead('cc'), vendorId: lotus.vial!.vendorId, productId: lotus.vial!.productId }, lotus, true);
    expect(p.source).toBe('vial');
  });
});

describe('board sessions', () => {
  afterEach(() => vi.unstubAllGlobals());
  const lotusDevice = (uid = LOTUS_UID) => {
    const dev = new FakeDevice();
    dev.vial = { protocol: 6, uid, xz: LOTUS_XZ };
    return dev;
  };
  const lotus = () => lotusProfile(fixtureKeymap, fixtureDef);

  test('no WebHID: null, no crash', async () => {
    vi.stubGlobal('navigator', {});
    expect(await reconnectProfileBoard(lotus())).toBeNull();
  });

  test('a profile set up by hand never reads a board', async () => {
    const dev = lotusDevice();
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
    const { vial: _vial, ...manual } = lotus();
    expect(await reconnectProfileBoard({ ...manual, source: 'manual' })).toBeNull();
    expect(dev.sent).toHaveLength(0);
  });

  test('on load only a board matching the profile is read', async () => {
    const other = lotusDevice();
    other.vendorId = 0x1234;
    const dev = lotusDevice();
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [other, dev] } });
    const read = await reconnectProfileBoard(lotus());
    expect(read?.keymap.layers).toEqual(fixtureKeymap.layers);
    expect(read?.definition).toEqual(fixtureDef);
    expect(read?.uid).toBe(LOTUS_UID_HEX);
    expect(other.sent).toHaveLength(0);
    expect(dev.opened).toBe(false);
  });

  test('a board with another uid is not read as the profile board', async () => {
    const dev = lotusDevice(new Uint8Array(8).fill(9));
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
    const p = lotus();
    expect(await reconnectProfileBoard({ ...p, vial: { ...p.vial!, uid: LOTUS_UID_HEX } })).toBeNull();
  });

  test('two reads of the same device at once share one read', async () => {
    const dev = lotusDevice();
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
    const [a, b] = await Promise.all([reconnectProfileBoard(lotus()), reconnectProfileBoard(lotus())]);
    expect(a?.keymap.layers).toEqual(fixtureKeymap.layers);
    expect(b?.keymap.layers).toEqual(fixtureKeymap.layers);
    expect(dev.sent.filter((r) => r[0] === 0xfe && r[1] === 0x01)).toHaveLength(1);
  });

  test('connect asks for any VIA or Vial board and reads it', async () => {
    const dev = lotusDevice();
    dev.vendorId = 0x4321;
    const requestDevice = vi.fn(async () => [dev]);
    vi.stubGlobal('navigator', { hid: { requestDevice } });
    const result = await connectAnyBoard();
    expect(requestDevice).toHaveBeenCalledWith({ filters: [{ usagePage: 0xff60, usage: 0x61 }] });
    expect(result.kind).toBe('vial');
    if (result.kind !== 'vial') return;
    expect(result.read).toMatchObject({ vendorId: 0x4321, uid: LOTUS_UID_HEX });
    expect(result.read.keymap.rows).toBe(10);
  });

  test('on Linux a board Chrome cannot open gets the udev hint', async () => {
    const dev = lotusDevice();
    dev.failOpen = true;
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', hid: { requestDevice: async () => [dev] } });
    await expect(connectAnyBoard()).rejects.toThrow(LINUX_OPEN_FAILED);
    expect(LINUX_OPEN_FAILED).toBe('On Linux, Chrome needs permission to read the board. Install the Vial udev rule, then reconnect.');
  });
});

describe('unplugged mid-read', () => {
  afterEach(() => vi.unstubAllGlobals());
  test('a board lost after opening says so, even on Linux', async () => {
    const dev = new FakeDevice();
    dev.vial = { protocol: 6, uid: LOTUS_UID, xz: LOTUS_XZ };
    dev.failSend = true;
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', hid: { requestDevice: async () => [dev] } });
    await expect(connectAnyBoard()).rejects.toThrow(BOARD_LOST);
    expect(BOARD_LOST).toBe('Lost the connection to the board. Plug it in and connect again.');
  });
});

describe('osLayoutTrusted', () => {
  afterEach(() => vi.unstubAllGlobals());
  const layout = (overrides: Record<string, string>) =>
    new Map([...'abcdefghijklmnopqrstuvwxyz'].map((c) => [`Key${c.toUpperCase()}`, overrides[c] ?? c]));

  test('US letters: trusted', async () => {
    vi.stubGlobal('navigator', { keyboard: { getLayoutMap: async () => layout({}) } });
    expect(await osLayoutTrusted()).toBe(true);
  });
  test('AZERTY letters: not trusted', async () => {
    vi.stubGlobal('navigator', { keyboard: { getLayoutMap: async () => layout({ a: 'q', q: 'a', z: 'w', w: 'z' }) } });
    expect(await osLayoutTrusted()).toBe(false);
  });
  test('no layout API: trusted', async () => {
    vi.stubGlobal('navigator', {});
    expect(await osLayoutTrusted()).toBe(true);
  });
});
