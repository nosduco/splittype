import { describe, expect, test } from 'vitest';
import crkbdJson from '../test/fixtures/qmk-crkbd-rev1.json';
import ergodoxJson from '../test/fixtures/qmk-ergodox-ez-base.json';
import lotusJson from '../test/fixtures/qmk-lotus58.json';
import { fixtureKeymap } from '../test/board';
import { ENTER, guessKeys, SPACE } from './guess';
import type { ProfileKey } from './profile';
import { parseQmkInfo, profileFromQmk } from './qmk';
import { generateShape, SHAPES } from './shapes';

const lotus = parseQmkInfo('tweetydabird/lotus58', lotusJson);
const crkbd = parseQmkInfo('crkbd/rev1', crkbdJson);
const corne = (layout = 'LAYOUT_split_3x6_3') => profileFromQmk(crkbd, layout, null, true).keys;
const at = (keys: ProfileKey[], hand: 'L' | 'R', row: string, col: number) => keys.find((k) => k.hand === hand && k.row === row && k.col === col)!;
/** A hand's thumb keys, innermost first. */
const thumbs = (keys: ProfileKey[], hand: 'L' | 'R') =>
  keys.filter((k) => k.hand === hand && k.row === 'thumb').sort((a, b) => (hand === 'L' ? b.cx - a.cx : a.cx - b.cx));
const isLetter = (c: number) => c >= 0x04 && c <= 0x1d;

describe('guessKeys', () => {
  test('guessed Lotus letters sit where the real Lotus has them', () => {
    const real = profileFromQmk(lotus, 'LAYOUT', fixtureKeymap, true).keys.filter((k) => isLetter(k.layers[0]));
    expect(real).toHaveLength(26);
    const guessed = new Map(guessKeys(profileFromQmk(lotus, 'LAYOUT', null, true).keys, null).map((k) => [k.id, k.layers[0]]));
    for (const k of real) expect([k.id, guessed.get(k.id)]).toEqual([k.id, k.layers[0]]);
  });

  test('the outer columns follow the common layout', () => {
    const g = guessKeys(corne(), null);
    expect(at(g, 'L', 'top', 0).layers).toEqual([0x2b]);
    expect(at(g, 'L', 'home', 0).layers).toEqual([0xe0]);
    expect(at(g, 'L', 'bottom', 0).layers).toEqual([0xe1]);
    expect(at(g, 'R', 'top', 0).layers).toEqual([0x2a]);
    expect(at(g, 'R', 'home', 0).layers).toEqual([0x34]);
    expect(at(g, 'R', 'bottom', 0).layers).toEqual([0xe5]);
  });

  test('a 5-column board puts a and ; on the outer column', () => {
    const g = guessKeys(corne('LAYOUT_split_3x5_3'), null);
    expect(at(g, 'L', 'home', 0).layers).toEqual([0x04]);
    expect(at(g, 'R', 'home', 0).layers).toEqual([0x33]);
  });

  test('thumbs are blank until Space is clicked', () => {
    const g = guessKeys(corne(), null);
    expect(g.filter((k) => k.row === 'thumb').every((k) => k.layers[0] === 0)).toBe(true);
  });

  test('Space goes where clicked and Enter mirrors it', () => {
    const keys = corne();
    const space = thumbs(keys, 'L')[0];
    const g = guessKeys(keys, space.id);
    const byId = new Map(g.map((k) => [k.id, k.layers[0]]));
    expect(byId.get(space.id)).toBe(SPACE);
    expect(byId.get(thumbs(keys, 'R')[0].id)).toBe(ENTER);
    expect(g.filter((k) => k.row === 'thumb' && k.layers[0] !== 0)).toHaveLength(2);
  });

  test('Space on a key that is not a thumb guesses no Enter', () => {
    const keys = corne();
    const key = at(keys, 'L', 'bottom', 0);
    const g = guessKeys(keys, key.id);
    expect(g.find((k) => k.id === key.id)!.layers).toEqual([SPACE]);
    expect(g.some((k) => k.layers[0] === ENTER)).toBe(false);
  });

  test('every shape gets all 26 letters', () => {
    for (const shape of Object.values(SHAPES)) {
      const keys = generateShape(shape.defaults).map((k) => ({ ...k, layers: [0] }));
      const letters = new Set(guessKeys(keys, null).map((k) => k.layers[0]).filter(isLetter));
      expect([shape.defaults.kind, letters.size]).toEqual([shape.defaults.kind, 26]);
    }
  });

  test('a half the inference cannot read stays blank', () => {
    // two rows of five per hand: no column of three keys, so every key falls back to one place
    const layout = [0, 1].flatMap((hand) =>
      [0, 1].flatMap((r) => [0, 1, 2, 3, 4].map((c) => ({ matrix: [hand * 2 + r, c], x: c + hand * 8, y: r })))
    );
    const board = parseQmkInfo('test/flat', { keyboards: { 'test/flat': { keyboard_name: 'Flat', matrix_size: { rows: 4, cols: 5 }, layouts: { LAYOUT: { layout } } } } });
    const g = guessKeys(profileFromQmk(board, 'LAYOUT', null, true).keys, null);
    expect(g.filter((k) => k.layers[0] !== 0)).toEqual([]);
  });

  test('a big board guesses without throwing', () => {
    const ergodox = parseQmkInfo('ergodox_ez/base', ergodoxJson);
    for (const layout of Object.keys(ergodox.layouts)) {
      const g = guessKeys(profileFromQmk(ergodox, layout, null, true).keys, null);
      expect(g.every((k) => k.layers.length === 1)).toBe(true);
    }
  });
});
