import { describe, expect, test } from 'vitest';
import { unlockGroups } from '../lessons/curriculum';
import q11Json from '../test/fixtures/qmk-keychron-q11.json';
import { codeForChar } from '../test/strokes';
import type { Finger } from './geometry';
import { codeToHid } from './hidcodes';
import { boardFromProfile, type BoardProfile, type ProfileKey, type ShapeParams } from './profile';
import { parseQmkInfo, profileFromQmk } from './qmk';
import { generateShape, SHAPES } from './shapes';
import { pressOrder } from '../setup/order';

const cols = (keys: ProfileKey[], hand: 'L' | 'R', row: string) =>
  keys.filter((k) => k.hand === hand && k.row === row).sort((a, b) => a.col - b.col);
const fingers = (keys: ProfileKey[]) => keys.map((k) => k.finger);
const shape = (over: Partial<ShapeParams>): ShapeParams => ({ ...SHAPES.columns.defaults, ...over });

describe('column shapes', () => {
  test('six columns: pinky, pinky, ring, middle, index, index; inner from col 5', () => {
    const home = cols(generateShape(shape({ columns: 6 })), 'L', 'home');
    expect(fingers(home)).toEqual<Finger[]>(['pinky', 'pinky', 'ring', 'middle', 'index', 'index']);
    expect(home.map((k) => k.inner)).toEqual([false, false, false, false, false, true]);
  });

  test('five columns: pinky, ring, middle, index, index; inner col 4', () => {
    const home = cols(generateShape(shape({ columns: 5 })), 'R', 'home');
    expect(fingers(home)).toEqual<Finger[]>(['pinky', 'ring', 'middle', 'index', 'index']);
    expect(home.map((k) => k.inner)).toEqual([false, false, false, false, true]);
  });

  test('seven columns add an inner index column', () => {
    const top = cols(generateShape(shape({ columns: 7 })), 'L', 'top');
    expect(fingers(top)).toEqual<Finger[]>(['pinky', 'pinky', 'ring', 'middle', 'index', 'index', 'index']);
    expect(top.map((k) => k.inner)).toEqual([false, false, false, false, false, true, true]);
  });

  test('number row, extra bottom row and thumbs appear as asked', () => {
    const keys = generateShape(shape({ columns: 6, numberRow: true, extraBottomRow: true, thumbs: 2 }));
    const left = keys.filter((k) => k.hand === 'L');
    expect(new Set(left.map((k) => k.row))).toEqual(new Set(['number', 'top', 'home', 'bottom', 'extra', 'thumb']));
    const thumbs = left.filter((k) => k.row === 'thumb');
    expect(thumbs).toHaveLength(2);
    expect(thumbs.every((k) => k.finger === 'thumb' && !k.inner)).toBe(true);
    expect(generateShape(shape({ numberRow: false })).some((k) => k.row === 'number')).toBe(false);
  });
});

test('row-split uses the touch-typing map', () => {
  const home = cols(generateShape(SHAPES['row-split'].defaults), 'L', 'home');
  expect(fingers(home)).toEqual<Finger[]>(['pinky', 'pinky', 'ring', 'middle', 'index', 'index']);
});

test('ids are unique and the halves mirror', () => {
  for (const kind of Object.keys(SHAPES) as (keyof typeof SHAPES)[]) {
    const keys = generateShape(SHAPES[kind].defaults);
    expect(new Set(keys.map((k) => k.id)).size).toBe(keys.length);
    const left = keys.filter((k) => k.hand === 'L');
    const right = keys.filter((k) => k.hand === 'R');
    expect(right).toHaveLength(left.length);
    for (const l of left) expect(right.some((r) => r.row === l.row && r.col === l.col && r.finger === l.finger)).toBe(true);
    expect(Math.min(...right.map((k) => k.cx))).toBeGreaterThan(Math.max(...left.map((k) => k.cx)));
  }
});

test('unlock groups on a five-column board start under the four fingers', () => {
  const layout: Record<string, string[]> = {
    'L:top': [...'qwert'],
    'L:home': [...'asdfg'],
    'L:bottom': [...'zxcvb'],
    'R:top': [...'poiuy'],
    'R:home': [...';lkjh'],
    'R:bottom': [...'/.,mn'],
  };
  const keys = generateShape(shape({ columns: 5, thumbs: 1 })).map((k) => {
    const ch = layout[`${k.hand}:${k.row}`]?.[k.col];
    const hid = ch ? codeToHid(codeForChar(ch)) : null;
    return { ...k, layers: [hid ?? (k.row === 'thumb' ? 0x2c : 0)] };
  });
  const p: BoardProfile = { id: 't', name: 't', source: 'manual', keys, encoders: [], layoutTrusted: true };
  const groups = unlockGroups(boardFromProfile(p));
  expect(groups[0].slice().sort()).toEqual([...'adfjkls;'].sort());
  expect(groups[1].slice().sort()).toEqual(['g', 'h']);
});

describe('thumb keys', () => {
  const thumbs = (keys: ProfileKey[], hand: 'L' | 'R') => keys.filter((k) => k.hand === hand && k.row === 'thumb');

  test('thumb keys sit in one row, outside to inside', () => {
    const keys = generateShape({ ...SHAPES['columns-number'].defaults, columns: 6, thumbs: 4 });
    for (const hand of ['L', 'R'] as const) {
      const ordered = pressOrder(thumbs(keys, hand));
      const colsSeen = ordered.map((k) => k.col);
      expect(new Set(colsSeen).size).toBe(4);
      expect(colsSeen).toEqual([...colsSeen].sort((a, b) => a - b));
    }
    const left = pressOrder(thumbs(keys, 'L')).map((k) => k.cx);
    for (let i = 1; i < left.length; i++) expect(left[i]).toBeGreaterThan(left[i - 1]);
  });

  test('no thumb key crosses into the other half', () => {
    for (const kind of Object.keys(SHAPES) as (keyof typeof SHAPES)[]) {
      const keys = generateShape({ ...SHAPES[kind].defaults, thumbs: 6 });
      const leftEdge = Math.max(...keys.filter((k) => k.hand === 'L').map((k) => k.cx + k.w / 2));
      const rightEdge = Math.min(...keys.filter((k) => k.hand === 'R').map((k) => k.cx - k.w / 2));
      expect(leftEdge, kind).toBeLessThan(rightEdge);
    }
  });

  test('big thumb clusters keep two rows of three', () => {
    const keys = generateShape({ ...SHAPES['thumb-cluster'].defaults, thumbs: 6 });
    for (const hand of ['L', 'R'] as const) {
      const ys = thumbs(keys, hand).map((k) => k.cy).sort((a, b) => a - b);
      // keys within a row differ by the arc only; the second row starts a key lower
      expect(ys[2] - ys[0]).toBeLessThan(0.5);
      expect(ys[3] - ys[2]).toBeGreaterThan(0.5);
    }
  });
});

test('a regular keyboard cut in half leans the same way on both halves, as on the real boards', () => {
  const across = (keys: { hand: string; row: string; col: number; cx: number }[], row: string, col: number) => {
    const at = (r: string, c: number) => keys.find((k) => k.hand === 'R' && k.row === r && k.col === c)!.cx;
    return at(row, col) - at('home', 4);
  };
  const shape = generateShape(SHAPES['row-split'].defaults);
  const q11 = profileFromQmk(parseQmkInfo('keychron/q11/ansi_encoder', q11Json), 'LAYOUT_91_ansi', null, true).keys;
  // U and 7 sit up to the left of J, M down to its right
  expect(across(q11, 'top', 4)).toBe(-0.25);
  for (const [row, col] of [['number', 4], ['top', 4], ['bottom', 4], ['bottom', 5]] as const) {
    expect(across(shape, row, col), `${row} ${col}`).toBe(across(q11, row, col));
  }
});
