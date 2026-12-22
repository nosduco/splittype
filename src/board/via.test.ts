import { afterEach, describe, expect, test, vi } from 'vitest';
import lotusJson from '../test/fixtures/qmk-lotus58.json';
import { cloneKeymap, fixtureKeymap } from '../test/board';
import { deadCatalog, fixtureCatalog } from '../test/catalog';
import { FakeDevice } from '../test/fakeHid';
import { CatalogError } from './catalog';
import type { KeymapData } from './keymap';
import { LOTUS_PRODUCT, LOTUS_VENDOR } from './profile';
import { parseQmkInfo, profileFromQmk, QmkError } from './qmk';
import { matchVia, readVia, refreshViaBoard, viaDevice, viaReadMatches, type ViaDevice } from './via';
import { connectAnyBoard } from './vial';

afterEach(() => vi.unstubAllGlobals());

const lotusBoard = () => parseQmkInfo('tweetydabird/lotus58', lotusJson);
const asHid = (d: FakeDevice) => d as unknown as HIDDevice;
const emptyKeymap = (): KeymapData => {
  const k = cloneKeymap();
  k.layers = k.layers.map((l) => l.map((row) => row.map(() => 0)));
  return k;
};
/** A VIA board with these ids that is never read. */
const ids = (vendorId: number, productId: number, productName = 'Some Board'): ViaDevice => ({
  vendorId,
  productId,
  productName,
  readKeymap: () => Promise.reject(new Error('not read')),
});

describe('connecting a VIA board', () => {
  test('a VIA board connects as VIA without reading its keymap yet', async () => {
    const dev = new FakeDevice();
    dev.vial = 'via';
    vi.stubGlobal('navigator', { hid: { requestDevice: async () => [dev] } });
    const result = await connectAnyBoard();
    expect(result.kind).toBe('via');
    if (result.kind !== 'via') return;
    expect([result.device.vendorId, result.device.productId, result.device.productName]).toEqual([LOTUS_VENDOR, LOTUS_PRODUCT, 'Lotus 58 Glow']);
    expect(dev.sent.length).toBeGreaterThan(0);
    expect(dev.sent.every((r) => r[0] === 0xfe && r[1] === 0x00)).toBe(true);
  });

  test('forceVia skips the Vial reads', async () => {
    const dev = new FakeDevice();
    vi.stubGlobal('navigator', { hid: { requestDevice: async () => [dev] } });
    const result = await connectAnyBoard({ forceVia: true });
    expect(result.kind).toBe('via');
    expect(dev.sent).toHaveLength(0);
  });
});

describe('matchVia', () => {
  test('several boards with the Lotus ids: choose', async () => {
    const m = await matchVia(ids(0xfeed, 0x23b0), fixtureCatalog());
    expect(m.kind).toBe('choose');
    if (m.kind === 'choose') {
      expect(m.candidates).toHaveLength(4);
      expect(m.candidates).toContain('tweetydabird/lotus58');
    }
  });

  test('one board with these ids is fetched straight away', async () => {
    const m = await matchVia(ids(0x3297, 0x4974), fixtureCatalog());
    expect(m.kind).toBe('board');
    if (m.kind === 'board') expect(m.board.path).toBe('ergodox_ez/base');
  });

  test('a generic id or an unknown one asks to search by product name', async () => {
    expect(await matchVia(ids(0xfeed, 0x0000, 'My Board'), fixtureCatalog())).toEqual({ kind: 'search', query: 'My Board' });
    expect(await matchVia(ids(0x1234, 0x5678, 'Other'), fixtureCatalog())).toEqual({ kind: 'search', query: 'Other' });
  });

  test('the only match with an unreadable layout asks to search', async () => {
    const broken = { ...fixtureCatalog(), board: () => Promise.reject(new QmkError()) };
    expect(await matchVia(ids(0x3297, 0x4974, 'Ergo'), broken)).toEqual({ kind: 'search', query: 'Ergo' });
  });

  test('an unreachable catalog fails', async () => {
    await expect(matchVia(ids(0xfeed, 0x23b0), deadCatalog())).rejects.toBeInstanceOf(CatalogError);
  });
});

describe('readVia', () => {
  test('reads the keymap with the allowed commands only', async () => {
    const dev = new FakeDevice();
    dev.vial = 'via';
    const result = await readVia(viaDevice(asHid(dev)), lotusBoard(), 'LAYOUT', true);
    expect(result.kind).toBe('ready');
    if (result.kind !== 'ready') return;
    expect(result.profile.source).toBe('via');
    expect(result.profile.keys.find((k) => k.id === '2,1')!.layers).toEqual(fixtureKeymap.layers.map((l) => l[2][1]));
    expect(result.keymap.layers).toEqual(fixtureKeymap.layers);
    expect(dev.sent.length).toBeGreaterThan(0);
    for (const r of dev.sent) expect([0x02, 0x11, 0x12]).toContain(r[0]);
    for (const r of dev.sent.filter((r) => r[0] === 0x02)) expect(r[1]).toBe(0x02);
    expect(dev.opened).toBe(false);
  });

  test('home-row mods on firmware from before QMK 0.19 are read, now and on later visits', async () => {
    const dev = new FakeDevice();
    // left Ctrl, Alt, Gui, Shift on a s d f, the right-hand ones on j k l ;
    const mods: Record<number, number> = { 0x04: 0x01, 0x16: 0x04, 0x07: 0x08, 0x09: 0x02, 0x0d: 0x12, 0x0e: 0x18, 0x0f: 0x14, 0x33: 0x11 };
    const withMods = (modTap: number, momentary: number): KeymapData => {
      const k = cloneKeymap();
      k.layers = k.layers.map((l, n) =>
        l.map((r) => r.map((c) => (n === 0 && mods[c] ? modTap | (mods[c] << 8) | c : c > 0x5220 && c < 0x5240 ? momentary | (c - 0x5220) : c < 0x5000 ? c : 0))),
      );
      return k;
    };
    dev.keymap = withMods(0x6000, 0x5100);
    const now = withMods(0x2000, 0x5220);
    const result = await readVia(viaDevice(asHid(dev)), lotusBoard(), 'LAYOUT', true);
    expect(result.kind).toBe('ready');
    if (result.kind !== 'ready') return;
    expect(result.keymap.layers).toEqual(now.layers);
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
    expect((await refreshViaBoard(result.profile))?.layers).toEqual(now.layers);
  });

  test('reports a mismatch when the letters are missing', async () => {
    const dev = new FakeDevice();
    dev.keymap = emptyKeymap();
    expect(await readVia(viaDevice(asHid(dev)), lotusBoard(), 'LAYOUT', true)).toEqual({ kind: 'mismatch' });
  });
});

describe('refreshViaBoard', () => {
  const viaProfile = () => profileFromQmk(lotusBoard(), 'LAYOUT', fixtureKeymap, true, { vendorId: LOTUS_VENDOR, productId: LOTUS_PRODUCT });

  test("a granted board with the profile's ids gives its keymap", async () => {
    const dev = new FakeDevice();
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
    expect((await refreshViaBoard(viaProfile()))?.layers).toEqual(fixtureKeymap.layers);
  });

  test('other ids, no VIA info or no WebHID give null', async () => {
    const dev = new FakeDevice();
    dev.vendorId = 0x1234;
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
    expect(await refreshViaBoard(viaProfile())).toBeNull();
    expect(dev.sent).toHaveLength(0);
    const { via: _via, ...plain } = viaProfile();
    expect(await refreshViaBoard(plain)).toBeNull();
    vi.stubGlobal('navigator', {});
    expect(await refreshViaBoard(viaProfile())).toBeNull();
  });
});

describe('a wrong board with a bigger matrix', () => {
  test('reading a Lotus as an Ergodox is a mismatch', async () => {
    const dev = new FakeDevice();
    const ergodox = await fixtureCatalog().board('ergodox_ez/base');
    const layout = Object.keys(ergodox.layouts).sort((a, b) => ergodox.layouts[b].length - ergodox.layouts[a].length)[0];
    expect(await readVia(viaDevice(asHid(dev)), ergodox, layout, true)).toEqual({ kind: 'mismatch' });
  });

  test('a bigger matrix that draws every position is a mismatch', async () => {
    // 10x7 read of the 10x6 Lotus: layer 0 holds every letter plus the start of layer 1
    const layout = Array.from({ length: 70 }, (_, i) => ({ matrix: [Math.floor(i / 7), i % 7], x: (i % 7) + (Math.floor(i / 7) >= 5 ? 8 : 0), y: Math.floor(i / 7) % 5 }));
    const wide = parseQmkInfo('test/wide', {
      keyboards: { 'test/wide': { keyboard_name: 'Wide', matrix_size: { rows: 10, cols: 7 }, layouts: { LAYOUT: { layout } } } },
    });
    const dev = new FakeDevice();
    expect(await readVia(viaDevice(asHid(dev)), wide, 'LAYOUT', true)).toEqual({ kind: 'mismatch' });
  });

  test('a transparent key on the base layer is a mismatch', () => {
    const p = profileFromQmk(lotusBoard(), 'LAYOUT', fixtureKeymap, true);
    expect(viaReadMatches(p)).toBe(true);
    const k = p.keys.find((key) => key.layers[0] === 0x2c)!; // Space
    expect(viaReadMatches({ ...p, keys: p.keys.map((key) => (key === k ? { ...key, layers: [0x0001, ...key.layers.slice(1)] } : key)) })).toBe(false);
  });
});
