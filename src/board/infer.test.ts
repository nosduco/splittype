import { describe, expect, test } from 'vitest';
import lotusJson from '../test/fixtures/lotus58-definition.json';
// From vial-kb/vial-qmk, branch vial, commit dd43959ae5c08d8a28d38a1acf7b04e86b14a344:
// keyboards/crkbd/keymaps/vial/vial.json, keyboards/lily58/rev1/keymaps/vial/vial.json,
// keyboards/sofle/rev1/keymaps/vial/vial.json, keyboards/ferris/sweep/keymaps/vial/vial.json
import crkbd from '../test/fixtures/vial-crkbd.json';
import lily58 from '../test/fixtures/vial-lily58.json';
import sofle from '../test/fixtures/vial-sofle.json';
import sweep from '../test/fixtures/vial-sweep.json';
import { posInfo } from './geometry';
import { inferKeyPos } from './infer';
import { parseKle, type VialDefinition } from './kle';
import { fingersFor } from './shapes';

const lotus = lotusJson as unknown as VialDefinition;
const INNER = ['4,0', '4,5', '9,0', '9,5'];

test('the Lotus main block and thumbs match today exactly', () => {
  for (const options of [8, 0]) {
    const inferred = inferKeyPos(parseKle(lotus, options).keys, 10);
    for (const [id, got] of inferred) {
      if (INNER.includes(id)) continue;
      const [r, c] = id.split(',').map(Number);
      const want = posInfo(r, c);
      expect({ id, ...got }).toEqual({ id, hand: want.hand, row: want.row, col: want.col, finger: want.finger, inner: want.inner });
    }
  }
});

test('the Lotus inner keys are index, inner, on the right hand', () => {
  const inferred = inferKeyPos(parseKle(lotus, 0).keys, 10);
  for (const id of INNER) {
    const got = inferred.get(id);
    expect(got, id).toBeDefined();
    expect(got).toMatchObject({ hand: posInfo(Number(id[0]), Number(id[2])).hand, finger: 'index', inner: true });
  }
});

const BOARDS: [string, unknown, number][] = [
  ['crkbd', crkbd, 6],
  ['lily58', lily58, 6],
  ['sofle', sofle, 6],
  ['sweep', sweep, 5],
];

describe.each(BOARDS)('%s', (name, json, n) => {
  const def = json as VialDefinition;
  const keys = parseKle(def, 0).keys;
  const inferred = [...inferKeyPos(keys, def.matrix.rows).values()];
  const hands = ['L', 'R'] as const;

  test(`${name}: every key is placed`, () => {
    expect(inferred).toHaveLength(keys.length);
  });

  test(`${name}: halves mirror`, () => {
    expect(inferred.filter((k) => k.hand === 'L').length).toBe(inferred.filter((k) => k.hand === 'R').length);
  });

  test(`${name}: main block has ${n} columns with the column finger rule`, () => {
    for (const hand of hands) {
      const main = inferred.filter((k) => k.hand === hand && k.row !== 'thumb' && k.col < n);
      expect(new Set(main.map((k) => k.col)).size).toBe(n);
      for (const k of main) expect(k.finger).toBe(fingersFor(n)[k.col]);
    }
  });

  test(`${name}: home row index column is ${n - 2}`, () => {
    for (const hand of hands) {
      const cols = inferred.filter((k) => k.hand === hand && k.row === 'home' && k.finger === 'index').map((k) => k.col);
      expect(Math.min(...cols)).toBe(n - 2);
    }
  });

  test(`${name}: at least 2 thumb keys per hand`, () => {
    for (const hand of hands) {
      const thumbs = inferred.filter((k) => k.hand === hand && k.row === 'thumb');
      expect(thumbs.length).toBeGreaterThanOrEqual(2);
      expect(thumbs.every((k) => k.finger === 'thumb' && !k.inner)).toBe(true);
    }
  });

  test(`${name}: any key outside the main block that is not a thumb is index and inner`, () => {
    for (const k of inferred.filter((k) => k.row !== 'thumb' && k.col >= n)) expect(k).toMatchObject({ finger: 'index', inner: true });
  });
});
