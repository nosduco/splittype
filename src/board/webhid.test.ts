import { afterEach, describe, expect, test, vi } from 'vitest';
import { fixtureKeymap as fixture } from '../test/board';
import { DEVICE_FILTER, readKeymap, reconnectBoard, ViaClient } from './webhid';

type Listener = (e: { data: DataView }) => void;

/** Answers VIA reads from the frozen fixture, like the real board. */
class FakeDevice {
  sent: Uint8Array[] = [];
  opened = false;
  collections = [{ usagePage: DEVICE_FILTER.usagePage, usage: DEVICE_FILTER.usage }];
  private listeners = new Set<Listener>();
  constructor(private silent = false) {}
  addEventListener(_: 'inputreport', fn: Listener) {
    this.listeners.add(fn);
  }
  removeEventListener(_: 'inputreport', fn: Listener) {
    this.listeners.delete(fn);
  }
  async open() {
    this.opened = true;
  }
  async close() {
    this.opened = false;
  }
  async sendReport(_reportId: number, data: BufferSource) {
    const req = new Uint8Array(data as ArrayBuffer);
    this.sent.push(req);
    if (this.silent) return;
    const res = new Uint8Array(32);
    res.set(req.slice(0, 4));
    if (req[0] === 0x02) new DataView(res.buffer).setUint32(2, fixture.layoutOptions);
    if (req[0] === 0x11) res[1] = fixture.layers.length;
    if (req[0] === 0x12) {
      const flat = fixture.layers.flat(2);
      const off = (req[1] << 8) | req[2];
      for (let i = 0; i < req[3]; i++) {
        const k = Math.floor((off + i) / 2);
        res[4 + i] = (off + i) % 2 === 0 ? flat[k] >> 8 : flat[k] & 0xff;
      }
    }
    setTimeout(() => this.listeners.forEach((fn) => fn({ data: new DataView(res.buffer) })), 0);
  }
}

const asDevice = (d: FakeDevice) => d as unknown as HIDDevice;

describe('ViaClient', () => {
  test('reads the whole keymap', async () => {
    const dev = new FakeDevice();
    expect(await readKeymap(new ViaClient(asDevice(dev)))).toEqual({
      rows: 10,
      cols: 6,
      layoutOptions: 8,
      layers: fixture.layers,
    });
    expect(dev.sent.every((r) => r.length === 32)).toBe(true);
    expect(dev.sent.every((r) => [0x02, 0x11, 0x12].includes(r[0]))).toBe(true);
    expect(dev.sent.filter((r) => r[0] === 0x12).every((r) => r[3] <= 28)).toBe(true);
  });
  test('refuses every command that is not a read', async () => {
    const dev = new FakeDevice();
    const c = new ViaClient(asDevice(dev));
    await expect(c.request([0x05, 0, 0, 0, 0x04])).rejects.toThrow(/not allowed/);
    await expect(c.request([0x03, 0x02])).rejects.toThrow(/not allowed/);
    await expect(c.request([0x02, 0x03])).rejects.toThrow(/not allowed/);
    await expect(c.request([0xfe, 0x00])).rejects.toThrow(/not allowed/);
    expect(dev.sent).toHaveLength(0);
  });
  test('times out when the board does not answer', async () => {
    await expect(new ViaClient(asDevice(new FakeDevice(true)), 50).request([0x11])).rejects.toThrow(/timeout/);
  });
});

describe('reconnectBoard', () => {
  afterEach(() => vi.unstubAllGlobals());
  test('no WebHID: null, no crash', async () => {
    vi.stubGlobal('navigator', {});
    expect(await reconnectBoard()).toBeNull();
  });
  test('no granted device: null', async () => {
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [] } });
    expect(await reconnectBoard()).toBeNull();
  });
  test('granted device: reads it and closes it', async () => {
    const dev = new FakeDevice();
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [{ ...dev, vendorId: 0x1234 }, dev] } });
    Object.assign(dev, { vendorId: DEVICE_FILTER.vendorId, productId: DEVICE_FILTER.productId });
    expect((await reconnectBoard())?.layers).toEqual(fixture.layers);
    expect(dev.opened).toBe(false);
  });
});
