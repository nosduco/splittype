import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { FakeDevice } from '../test/fakeHid';
import { MAX_COMPRESSED, readVialDefinition, VialError } from './vial';
import { ViaClient } from './webhid';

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

test('a missing reply mid-read aborts the whole read', async () => {
  const dev = board(lotusXz);
  dev.dropPage = 3;
  expect((await failure(readVialDefinition(client(dev)))).kind).toBe('timeout');
  expect(pageReads(dev)).toBe(4);
});

test('over 1 MB unpacked is rejected', async () => {
  expect((await failure(readVialDefinition(client(board(fixture('big.xz')))))).kind).toBe('bad-definition');
});
