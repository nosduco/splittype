import { describe, expect, test } from 'vitest';
import { fixtureKeymap as fixture } from '../test/board';
import { FakeDevice } from '../test/fakeHid';
import { readKeymap, ViaClient } from './webhid';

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

describe('keymap reads', () => {
  test('a keymap reply for another offset is ignored', async () => {
    const dev = new FakeDevice();
    dev.staleReplies = true;
    expect((await readKeymap(new ViaClient(asDevice(dev)))).layers).toEqual(fixture.layers);
  });
});
