import { describe, expect, test } from 'vitest';
import listJson from '../test/fixtures/qmk-keyboard-list.json';
import lotusJson from '../test/fixtures/qmk-lotus58.json';
import q11Json from '../test/fixtures/qmk-keychron-q11.json';
import raiseJson from '../test/fixtures/qmk-dygma-raise.json';
import crkbdJson from '../test/fixtures/qmk-crkbd-rev1.json';
import klorJson from '../test/fixtures/qmk-klor.json';
import ergodoxJson from '../test/fixtures/qmk-ergodox-ez-base.json';
import rotatedJson from '../test/fixtures/qmk-rotated.json';
import usbJson from '../test/fixtures/qmk-usb.json';
import { cloneKeymap, fixtureDef, fixtureKeymap } from '../test/board';
import { rotate } from './kle';
import { lotusProfile } from './profile';
import {
  allLettersOnBase,
  BAD_LAYOUT,
  BOARD_ALIASES,
  defaultLayout,
  parseQmkInfo,
  profileFromQmk,
  QmkError,
  searchBoards,
  usbCandidates,
} from './qmk';

const LIST = (listJson as { keyboards: string[] }).keyboards;
const lotus = () => parseQmkInfo('tweetydabird/lotus58', lotusJson);

/** A one-board info.json with the given board fields, for validation tests. */
const info = (board: Record<string, unknown>) => ({
  keyboards: { 'test/board': { keyboard_name: 'Test', matrix_size: { rows: 2, cols: 2 }, ...board } },
});
const layout = (...keys: Record<string, unknown>[]) => ({ layout: keys });
const ok = { matrix: [0, 0], x: 0, y: 0 };

describe('parseQmkInfo', () => {
  test('parses the Lotus', () => {
    const b = lotus();
    expect(b.name).toBe('Lotus 58 Glow');
    expect([b.rows, b.cols]).toEqual([10, 6]);
    expect(b.layouts.LAYOUT).toHaveLength(60);
    const entry = (lotusJson.keyboards['tweetydabird/lotus58'].layouts.LAYOUT.layout as { matrix: number[]; x: number; y: number }[]).find(
      (e) => e.matrix[0] === 0 && e.matrix[1] === 0,
    )!;
    const key = b.layouts.LAYOUT.find((k) => k.id === '0,0')!;
    expect([key.cx, key.cy]).toEqual([entry.x + 0.5, entry.y + 0.5]);
  });

  test('the Lotus from QMK gets the Lotus fingers', () => {
    const fromQmk = new Map(profileFromQmk(lotus(), 'LAYOUT', null, true).keys.map((k) => [k.id, k]));
    for (const k of lotusProfile(fixtureKeymap, fixtureDef).keys) {
      const q = fromQmk.get(k.id);
      expect(q, k.id).toBeTruthy();
      expect([q!.hand, q!.row, q!.finger], k.id).toEqual([k.hand, k.row, k.finger]);
    }
  });

  test("rotation follows QMK: clockwise about rx, ry, default the key's own x, y", () => {
    const [a, b] = parseQmkInfo('test/rotated', rotatedJson).layouts.LAYOUT;
    expect([a.cx, a.cy]).toEqual(rotate(0.5, 0.5, 2, 3, 15));
    expect(a.rotation).toBe(15);
    expect([b.cx, b.cy]).toEqual(rotate(4.5, 0.5, 4, 0, -10));
    expect(b.rotation).toBe(-10);
  });

  test('picks the layout with the most keys', () => {
    expect(defaultLayout(parseQmkInfo('crkbd/rev1', crkbdJson))).toBe('LAYOUT_split_3x6_3');
  });

  test('picks the ANSI layout over a bigger ISO one, except on an ISO board', () => {
    const q11 = parseQmkInfo('keychron/q11/ansi_encoder', q11Json);
    expect(defaultLayout(q11)).toBe('LAYOUT_91_ansi');
    expect(defaultLayout({ ...q11, path: 'keychron/q11/iso_encoder' })).toBe('LAYOUT_92_iso');
    expect(defaultLayout(parseQmkInfo('handwired/dygma/raise/ansi', raiseJson))).toBe('LAYOUT_ansi');
  });

  test('an Ergodox draws without trouble', () => {
    const b = parseQmkInfo('ergodox_ez/base', ergodoxJson);
    expect(Object.keys(b.layouts)).toHaveLength(4);
    for (const name of Object.keys(b.layouts)) {
      const p = profileFromQmk(b, name, null, true);
      expect(p.keys.length, name).toBe(b.layouts[name].length);
      expect(p.keys.every((k) => (k.hand === 'L' || k.hand === 'R') && !!k.finger), name).toBe(true);
    }
  });
});

describe('catalog data is untrusted', () => {
  test('a matrix of 0 or 33 rows or columns is refused', () => {
    for (const matrix_size of [{ rows: 0, cols: 2 }, { rows: 33, cols: 2 }, { rows: 2, cols: 0 }, { rows: 2, cols: 33 }, { rows: 1.5, cols: 2 }]) {
      expect(() => parseQmkInfo('test/board', info({ matrix_size, layouts: { L: layout(ok) } })), JSON.stringify(matrix_size)).toThrow(QmkError);
    }
  });

  test('a key outside the matrix drops its layout', () => {
    const b = parseQmkInfo('test/board', info({ layouts: { BAD: layout(ok, { matrix: [2, 0], x: 1, y: 0 }), GOOD: layout(ok) } }));
    expect(Object.keys(b.layouts)).toEqual(['GOOD']);
  });

  test('more than 200 keys drops the layout', () => {
    const many = Array.from({ length: 201 }, (_, i) => ({ matrix: [Math.floor(i / 32), i % 32], x: i, y: 0 }));
    const b = parseQmkInfo('test/board', info({ matrix_size: { rows: 32, cols: 32 }, layouts: { BIG: layout(...many), GOOD: layout(ok) } }));
    expect(Object.keys(b.layouts)).toEqual(['GOOD']);
  });

  test('a coordinate that is not finite or beyond 100 drops the layout', () => {
    for (const bad of [{ x: Number.NaN }, { y: 101 }, { x: -101 }, { x: '1' }, { rx: 1e9, r: 5 }]) {
      const b = parseQmkInfo('test/board', info({ layouts: { BAD: layout({ ...ok, ...bad }), GOOD: layout(ok) } }));
      expect(Object.keys(b.layouts), JSON.stringify(bad)).toEqual(['GOOD']);
    }
  });

  test('a width or height outside 0.25 to 10 drops the layout', () => {
    for (const bad of [{ w: 0.1 }, { h: 11 }, { w: 0 }]) {
      const b = parseQmkInfo('test/board', info({ layouts: { BAD: layout({ ...ok, ...bad }), GOOD: layout(ok) } }));
      expect(Object.keys(b.layouts), JSON.stringify(bad)).toEqual(['GOOD']);
    }
  });

  test('a repeated matrix position drops the layout', () => {
    const b = parseQmkInfo('test/board', info({ layouts: { BAD: layout(ok, { ...ok, x: 1 }), GOOD: layout(ok) } }));
    expect(Object.keys(b.layouts)).toEqual(['GOOD']);
  });

  test('no usable layout is a bad layout', () => {
    expect(() => parseQmkInfo('test/board', info({ layouts: { BAD: layout({ matrix: [9, 9], x: 0, y: 0 }) } }))).toThrow(BAD_LAYOUT);
    expect(() => parseQmkInfo('test/board', info({ layouts: {} }))).toThrow(QmkError);
    expect(() => parseQmkInfo('test/board', info({ layouts: 'no' }))).toThrow(QmkError);
  });

  test('a missing name gives the path, a long one is cut to 40', () => {
    expect(parseQmkInfo('test/board', info({ keyboard_name: undefined, layouts: { L: layout(ok) } })).name).toBe('test/board');
    expect(parseQmkInfo('test/board', info({ keyboard_name: 'x'.repeat(60), layouts: { L: layout(ok) } })).name).toHaveLength(40);
  });

  test('a response without this board is refused', () => {
    expect(() => parseQmkInfo('other/board', info({ layouts: { L: layout(ok) } }))).toThrow(QmkError);
    expect(() => parseQmkInfo('test/board', null)).toThrow(QmkError);
  });
});

describe('searchBoards', () => {
  test('corne lists the Corne first', () => {
    expect(searchBoards(LIST, 'corne')[0]).toMatch(/^crkbd\//);
  });

  test('lily58 lists only Lily58 boards', () => {
    const found = searchBoards(LIST, 'lily58');
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((p) => p.includes('lily58'))).toBe(true);
  });

  test("a VIA board's product name finds it", () => {
    expect(searchBoards(LIST, 'Lotus 58 Glow VIAL')[0]).toBe('tweetydabird/lotus58');
  });

  test('nothing to search finds nothing, and never more than 8', () => {
    expect(searchBoards(LIST, '')).toEqual([]);
    expect(searchBoards(LIST, '  ')).toEqual([]);
    expect(searchBoards(LIST, 'zzzz')).toEqual([]);
    expect(searchBoards(LIST, 'a').length).toBe(8);
  });

  test('every alias points at a real board', () => {
    for (const [name, target] of Object.entries(BOARD_ALIASES)) {
      expect(
        LIST.some((p) => p === target || p.startsWith(`${target}/`)),
        name,
      ).toBe(true);
    }
  });
});

describe('usbCandidates', () => {
  test('finds every board sharing a USB id', () => {
    const lotusIds = usbCandidates(usbJson, 0xfeed, 0x23b0);
    expect(lotusIds).toHaveLength(4);
    expect(lotusIds).toContain('tweetydabird/lotus58');
    expect(lotusIds.every((p) => p.startsWith('tweetydabird/'))).toBe(true);
    expect(lotusIds).toEqual([...lotusIds].sort());
    expect(usbCandidates(usbJson, 0x4653, 0x0001)).toEqual(['crkbd/r2g', 'crkbd/rev1']);
  });

  test('hex case does not matter', () => {
    const lower = { usb: { '0xfeed': { '0x23b0': { 'a/b': {} } } } };
    const upper = { usb: { '0xFEED': { '0x23B0': { 'a/b': {} } } } };
    expect(usbCandidates(lower, 0xfeed, 0x23b0)).toEqual(['a/b']);
    expect(usbCandidates(upper, 0xfeed, 0x23b0)).toEqual(['a/b']);
  });

  test('unknown ids and odd data give nothing', () => {
    expect(usbCandidates(usbJson, 0x1234, 0x5678)).toEqual([]);
    expect(usbCandidates(null, 0xfeed, 0x23b0)).toEqual([]);
    expect(usbCandidates({ usb: 'x' }, 0xfeed, 0x23b0)).toEqual([]);
    expect(usbCandidates({ usb: { '0xFEED': { '0x23B0': ['x'] } } }, 0xfeed, 0x23b0)).toEqual([]);
  });
});

describe('profileFromQmk', () => {
  test('a board found by name has no keycodes yet', () => {
    const p = profileFromQmk(lotus(), 'LAYOUT', null, true);
    expect(p.source).toBe('manual');
    expect(p.id).toBe('qmk-tweetydabird/lotus58-LAYOUT');
    expect(p.name).toBe('Lotus 58 Glow');
    expect(p.catalog).toEqual({ path: 'tweetydabird/lotus58', layout: 'LAYOUT' });
    expect(p.via).toBeUndefined();
    expect(p.encoders).toEqual([]);
    expect(p.keys.every((k) => k.layers.length === 0)).toBe(true);
  });

  test('a VIA board takes its keycodes from the keymap read', () => {
    const p = profileFromQmk(lotus(), 'LAYOUT', fixtureKeymap, false, { vendorId: 0xfeed, productId: 0x23b0 });
    expect(p.source).toBe('via');
    expect(p.id).toBe('via-feed-23b0');
    expect(p.layoutTrusted).toBe(false);
    expect(p.via).toEqual({ path: 'tweetydabird/lotus58', layout: 'LAYOUT', vendorId: 0xfeed, productId: 0x23b0, rows: 10, cols: 6 });
    expect(p.keys.find((k) => k.id === '2,1')!.layers).toEqual(fixtureKeymap.layers.map((l) => l[2][1]));
  });
});

describe('allLettersOnBase', () => {
  test('the Lotus keymap has every letter', () => {
    expect(allLettersOnBase(profileFromQmk(lotus(), 'LAYOUT', fixtureKeymap, true, { vendorId: 1, productId: 2 }))).toBe(true);
  });

  test('a keymap of nothing has no letters', () => {
    const empty = cloneKeymap();
    empty.layers = empty.layers.map((l) => l.map((row) => row.map(() => 0)));
    expect(allLettersOnBase(profileFromQmk(lotus(), 'LAYOUT', empty, true, { vendorId: 1, productId: 2 }))).toBe(false);
  });
});

describe('rows of a board whose keys were read', () => {
  const klor = parseQmkInfo('geigeigeist/klor', klorJson);
  /** The Klor's letters as its default keymap has them: three letter rows over a thumb row that looks like a fourth. */
  const at: Record<string, number> = {};
  const place = (row: number, cols: number[], chars: string) => [...chars].forEach((c, i) => (at[`${row},${cols[i]}`] = 0x04 + c.charCodeAt(0) - 97));
  place(0, [1, 2, 3, 4, 5], 'qwert');
  place(1, [1, 2, 3, 4, 5], 'asdfg');
  place(2, [1, 2, 3, 4, 5], 'zxcvb');
  place(4, [5, 4, 3, 2, 1], 'yuiop');
  place(5, [5, 4, 3, 2], 'hjkl');
  place(6, [5, 4], 'nm');
  const layers = [Array.from({ length: klor.rows }, (_, r) => Array.from({ length: klor.cols }, (_, c) => at[`${r},${c}`] ?? 0))];
  const read = (keymap: number[][][] | null) =>
    profileFromQmk(klor, 'LAYOUT', keymap && { rows: klor.rows, cols: klor.cols, layers: keymap, layoutOptions: 0 }, true);
  const rowOf = (p: ReturnType<typeof read>, c: string) => p.keys.find((k) => k.layers[0] === 0x04 + c.charCodeAt(0) - 97)!.row;

  test('the letters name the rows when the shape alone reads them one off', () => {
    const p = read(layers);
    expect([...'qwertyuiop'].map((c) => rowOf(p, c))).toEqual(Array(10).fill('top'));
    expect([...'asdfghjkl'].map((c) => rowOf(p, c))).toEqual(Array(9).fill('home'));
    expect([...'zxcvbnm'].map((c) => rowOf(p, c))).toEqual(Array(7).fill('bottom'));
    // the row under them, where Space sits
    expect(p.keys.filter((k) => /^[37],[1-4]$/.test(k.id)).map((k) => k.finger)).toEqual(Array(8).fill('thumb'));
  });

  // Colemak keeps only 4 letters of the right hand on the bottom two rows, Dvorak 2 of the left
  test.each([
    ['Colemak', 'qwfpgjluy;arstdhneiozxcvbkm,./'],
    ['Dvorak', "',.pyfgcrlaoeuidhtns;qjkxbmwvz"],
  ])('a %s keymap corrects both halves', (_, keys) => {
    const qwerty = 'qwertyuiopasdfghjkl;zxcvbnm,./';
    const spot = new Map(Object.entries(at).map(([id, code]) => [String.fromCharCode(97 + code - 0x04), id]));
    const moved = layers[0].map((row) => row.map(() => 0));
    for (const [c, id] of spot) {
      const [r, col] = id.split(',').map(Number);
      const typed = keys[qwerty.indexOf(c)];
      if (/[a-z]/.test(typed)) moved[r][col] = 0x04 + typed.charCodeAt(0) - 97;
    }
    const byId = new Map(read([moved]).keys.map((k) => [k.id, k.row]));
    const rows = (chars: string) => new Set([...chars].map((c) => byId.get(spot.get(c)!)));
    expect(rows('qwertyuiop')).toEqual(new Set(['top']));
    expect(rows('asdfghjkl')).toEqual(new Set(['home']));
    expect(rows('zxcvbnm')).toEqual(new Set(['bottom']));
  });

  test('a board whose rows are right already keeps them', () => {
    const own = profileFromQmk(lotus(), 'LAYOUT', fixtureKeymap, true).keys;
    const drawn = profileFromQmk(lotus(), 'LAYOUT', null, true).keys;
    expect(own.map((k) => [k.id, k.row])).toEqual(drawn.map((k) => [k.id, k.row]));
  });
});
