import { expect, test } from 'vitest';
import { cloneKeymap, fixtureDef, fixtureKeymap } from '../test/board';
import { posInfo } from './geometry';
import { decodeKeycode } from './keycodes';
import { parseKle } from './kle';
import { boardFromProfile, lotusProfile, withKeymap } from './profile';

const profile = lotusProfile(fixtureKeymap, fixtureDef);

test('the Lotus profile builds the same board as before', () => {
  const board = boardFromProfile(profile);
  const phys = new Map(parseKle(fixtureDef, fixtureKeymap.layoutOptions).keys.map((k) => [k.id, k]));
  expect(board.keys).toHaveLength(phys.size);
  for (const k of board.keys) {
    const [r, c] = k.id.split(',').map(Number);
    const pos = posInfo(r, c);
    expect({ hand: k.hand, row: k.row, col: k.col, finger: k.finger }).toEqual({
      hand: pos.hand,
      row: pos.row,
      col: pos.col,
      finger: pos.finger,
    });
    expect(k.phys).toEqual(phys.get(k.id));
    expect(k.layers).toEqual(fixtureKeymap.layers.map((l) => decodeKeycode(l[r][c])));
  }
  expect(board.layoutTrusted).toBe(true);
});

test('inner marks the inner index column and beyond', () => {
  for (const k of boardFromProfile(profile).keys) expect(k.inner).toBe(k.col >= 5);
});

test('withKeymap swaps layers and keeps everything else', () => {
  const data = cloneKeymap();
  data.layers[0][2][1] = 0x1b;
  const next = withKeymap(profile, data);
  const changed = next.keys.filter((k, i) => JSON.stringify(k) !== JSON.stringify(profile.keys[i]));
  expect(changed.map((k) => k.id)).toEqual(['2,1']);
  expect(changed[0].layers[0]).toBe(0x1b);
  expect({ ...next, keys: [] }).toEqual({ ...profile, keys: [] });
});

test('a profile survives a JSON round trip', () => {
  const strip = (b: ReturnType<typeof boardFromProfile>) => ({ ...b, byId: null });
  expect(strip(boardFromProfile(JSON.parse(JSON.stringify(profile))))).toEqual(strip(boardFromProfile(profile)));
});
