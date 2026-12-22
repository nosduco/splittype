import { describe, expect, test } from 'vitest';
import crkbdJson from '../test/fixtures/qmk-crkbd-rev1.json';
import ergodoxJson from '../test/fixtures/qmk-ergodox-ez-base.json';
import q11Json from '../test/fixtures/qmk-keychron-q11.json';
import raiseJson from '../test/fixtures/qmk-dygma-raise.json';
import kinesisJson from '../test/fixtures/qmk-kinesis-kint41.json';
import quefrencyJson from '../test/fixtures/qmk-quefrency-rev6.json';
import sincJson from '../test/fixtures/qmk-sinc-rev4.json';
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
    // two rows of three per hand: no column of three keys, and too few keys a row to read as rows
    const layout = [0, 1].flatMap((hand) =>
      [0, 1].flatMap((r) => [0, 1, 2].map((c) => ({ matrix: [hand * 2 + r, c], x: c + hand * 8, y: r })))
    );
    const board = parseQmkInfo('test/flat', { keyboards: { 'test/flat': { keyboard_name: 'Flat', matrix_size: { rows: 4, cols: 3 }, layouts: { LAYOUT: { layout } } } } });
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

/** What each base-layer letter key types, by letter; a letter on no key or on two keys fails. */
const letterKeys = (keys: ProfileKey[]) => {
  const out = new Map<string, ProfileKey>();
  for (const k of keys.filter((k) => isLetter(k.layers[0]))) {
    const c = String.fromCharCode(97 + k.layers[0] - 0x04);
    expect(out.has(c), `${c} on two keys`).toBe(false);
    out.set(c, k);
  }
  return out;
};
const ALPHABET = [...'abcdefghijklmnopqrstuvwxyz'];

describe('boards the column reading does not fit', () => {
  const q11 = parseQmkInfo('keychron/q11/ansi_encoder', q11Json);
  const raise = parseQmkInfo('handwired/dygma/raise/ansi', raiseJson);
  const ergodox = parseQmkInfo('ergodox_ez/base', ergodoxJson);

  const kinesis = parseQmkInfo('kinesis/kint41', kinesisJson);
  const quefrency = parseQmkInfo('keebio/quefrency/rev6', quefrencyJson);
  const sinc = parseQmkInfo('keebio/sinc/rev4', sincJson);

  test.each([
    ...[kinesis, quefrency, sinc].flatMap((b) => Object.keys(b.layouts).map((l) => [b, l] as const)),
    ...Object.keys(q11.layouts).map((l) => [q11, l] as const),
    ...Object.keys(raise.layouts).map((l) => [raise, l] as const),
    ...Object.keys(ergodox.layouts).map((l) => [ergodox, l] as const),
  ])('%s %s: every letter is guessed once, on its finger', (board, layout) => {
    const letters = letterKeys(guessKeys(profileFromQmk(board, layout, null, true).keys, null));
    expect([...letters.keys()].sort()).toEqual(ALPHABET);
    const finger = (c: string) => letters.get(c)!.finger;
    expect([finger('a'), finger('s'), finger('d'), finger('f'), finger('g')]).toEqual(['pinky', 'ring', 'middle', 'index', 'index']);
    expect([finger('h'), finger('j'), finger('k'), finger('l')]).toEqual(['index', 'index', 'middle', 'ring']);
    expect(['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'].map((c) => letters.get(c)!.row)).toEqual(Array(9).fill('home'));
    expect(['q', 't', 'y', 'p'].map((c) => letters.get(c)!.row)).toEqual(Array(4).fill('top'));
    expect(['z', 'b', 'n', 'm'].map((c) => letters.get(c)!.row)).toEqual(Array(4).fill('bottom'));
    expect(['g', 't', 'b', 'h', 'y', 'n'].every((c) => letters.get(c)!.inner)).toBe(true);
  });

  // where each board's default keymap has the letters at the ends of its rows
  test.each([
    [quefrency, { q: '1,3', p: '6,4', a: '2,3', l: '7,3', z: '3,4', m: '8,1' }],
    [sinc, { q: '1,3', p: '7,4', a: '2,3', l: '8,3', z: '3,4', m: '9,1' }],
    [kinesis, { q: '1,1', p: '10,1', a: '1,2', l: '9,2', z: '1,3', m: '7,3' }],
  ])('%s: the letters are guessed on the keys that type them', (board, want) => {
    for (const layout of Object.keys(board.layouts)) {
      const letters = letterKeys(guessKeys(profileFromQmk(board, layout, null, true).keys, null));
      expect(Object.fromEntries(Object.keys(want).map((c) => [c, letters.get(c)!.id])), layout).toEqual(want);
    }
  });

  test('a regular keyboard cut in half gets its number row and the keys outside the letters', () => {
    const g = guessKeys(profileFromQmk(q11, 'LAYOUT_91_ansi', null, true).keys, null);
    const code = (hand: 'L' | 'R', row: string) =>
      g.filter((k) => k.hand === hand && k.row === row).sort((a, b) => a.cx - b.cx).map((k) => k.layers[0]).filter((c) => c !== 0);
    // ` 1 2 3 4 5 6 | 7 8 9 0 - = Backspace, Tab, Caps Lock, both Shifts, [ ] \\, ' and Enter
    expect(code('L', 'number')).toEqual([0x35, 0x1e, 0x1f, 0x20, 0x21, 0x22, 0x23]);
    expect(code('R', 'number')).toEqual([0x24, 0x25, 0x26, 0x27, 0x2d, 0x2e, 0x2a]);
    expect(code('L', 'top')[0]).toBe(0x2b);
    expect(code('L', 'home')[0]).toBe(0x39);
    expect(code('L', 'bottom')[0]).toBe(0xe1);
    expect(code('R', 'top').slice(-3)).toEqual([0x2f, 0x30, 0x31]);
    expect(code('R', 'home').slice(-2)).toEqual([0x34, 0x28]);
    expect(code('R', 'bottom').at(-1)).toBe(0xe5);
  });

  test('the wide key across from a wide Space is Space too, not Enter', () => {
    const keys = profileFromQmk(q11, 'LAYOUT_91_ansi', null, true).keys;
    const leftSpace = thumbs(keys, 'L')[0];
    expect(leftSpace.w).toBeGreaterThanOrEqual(2);
    const g = guessKeys(keys, leftSpace.id);
    const rightSpace = thumbs(g, 'R')[0];
    expect(rightSpace.w).toBeGreaterThanOrEqual(2);
    expect(rightSpace.layers).toEqual([SPACE]);
    expect(g.filter((k) => k.layers[0] === ENTER).every((k) => k.row !== 'thumb')).toBe(true);
  });

  test('the regular keyboard shape guesses like the standard keyboard', () => {
    const shape = generateShape(SHAPES['row-split'].defaults).map((k) => ({ ...k, layers: [0] }));
    const g = guessKeys(shape, null);
    expect(at(g, 'L', 'number', 0).layers).toEqual([0x35]);
    expect(at(g, 'L', 'home', 0).layers).toEqual([0x39]);
    expect(at(g, 'R', 'top', 0).layers).toEqual([0x2f]);
    expect([...letterKeys(g).keys()].sort()).toEqual(ALPHABET);
  });
});
