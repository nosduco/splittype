import { afterEach, describe, expect, test, vi } from 'vitest';
import { fixtureKeymap as fixture } from '../test/board';
import { FakeDevice } from '../test/fakeHid';
import { DEVICE_FILTER, readKeymap, reconnectBoard, ViaClient } from './webhid';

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
    expect(dev.sent).toHaveLength(0);
  });
  test('0xFE 0x04 and 0x01 are not allowed', async () => {
    const dev = new FakeDevice();
    const c = new ViaClient(asDevice(dev));
    await expect(c.request([0xfe, 0x04])).rejects.toThrow(/not allowed/);
    await expect(c.request([0xfe, 0x05, 0, 0])).rejects.toThrow(/not allowed/);
    await expect(c.request([0xfe])).rejects.toThrow(/not allowed/);
    await expect(c.request([0x01])).rejects.toThrow(/not allowed/);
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

// Final review item 4: StrictMode runs the load effect twice; both reads must share one device session.
describe('single-flight reads', () => {
  afterEach(() => vi.unstubAllGlobals());
  test('two reads of the same device at once share one read', async () => {
    const dev = new FakeDevice();
    vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
    const [a, b] = await Promise.all([reconnectBoard(), reconnectBoard()]);
    expect(a?.layers).toEqual(fixture.layers);
    expect(b?.layers).toEqual(fixture.layers);
    expect(dev.opened).toBe(false);
  });
  test('a keymap reply for another offset is ignored', async () => {
    const dev = new FakeDevice();
    dev.staleReplies = true;
    expect((await readKeymap(new ViaClient(asDevice(dev)))).layers).toEqual(fixture.layers);
  });
});
