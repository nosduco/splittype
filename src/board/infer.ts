import type { Finger, Hand, KeyPos, RowName } from './geometry';
import type { PhysicalKey } from './kle';
import { fingersFor } from './shapes';

export type InferredPos = Omit<KeyPos, 'id' | 'matrixRow' | 'matrixCol'>;

/** Keys whose distance from the outer edge differs by less than this share a column. */
const COLUMN_TOLERANCE = 0.2;
/** Vertical gap range between neighbours in one column. */
const MIN_ROW_GAP = 0.6;
const MAX_ROW_GAP = 1.4;
/** A leftover key this far below its column's bottom key is a thumb key. */
const THUMB_DROP = 0.5;
/** A hand with fewer columns than this is read row by row, as a regular keyboard cut in half. */
const MIN_COLUMNS = 4;
/** Keys whose centres sit closer than this vertically share a row, on a board read row by row. */
const ROW_TOLERANCE = 0.5;
/** Keys shorter than this (the small function keys of a Kinesis) say nothing about the columns. */
const MIN_KEY_HEIGHT = 0.9;
/** Letter keys on the inner side of a row read row by row: all one unit wide, unlike a row of split spacebars. */
const INNER_LETTERS = 5;

const ROWS_BY_COUNT: Record<number, RowName[]> = {
  2: ['home', 'bottom'],
  3: ['top', 'home', 'bottom'],
  4: ['number', 'top', 'home', 'bottom'],
  5: ['number', 'top', 'home', 'bottom', 'extra'],
};

const matrixRow = (k: PhysicalKey) => Number(k.id.split(',')[0]);

/**
 * QMK split boards put the left half in the first half of the matrix rows. Trust that when it
 * separates the keys by position; otherwise split at the horizontal midpoint.
 */
function splitHands(keys: PhysicalKey[], matrixRows: number): Map<string, Hand> {
  const half = matrixRows / 2;
  const left = keys.filter((k) => matrixRow(k) < half);
  const right = keys.filter((k) => matrixRow(k) >= half);
  const out = new Map<string, Hand>();
  if (left.length && right.length && Math.max(...left.map((k) => k.cx)) < Math.min(...right.map((k) => k.cx))) {
    for (const k of left) out.set(k.id, 'L');
    for (const k of right) out.set(k.id, 'R');
    return out;
  }
  const xs = keys.map((k) => k.cx);
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  for (const k of keys) out.set(k.id, k.cx < mid ? 'L' : 'R');
  return out;
}

interface Placed {
  key: PhysicalKey;
  /** Distance from this hand's outer edge. */
  d: number;
}

/** The longest run of keys, top to bottom, spaced like rows. */
function longestRun<P extends { key: { cy: number } }>(col: P[]): P[] {
  const sorted = [...col].sort((a, b) => a.key.cy - b.key.cy);
  let best: P[] = [];
  let run: P[] = [];
  for (const p of sorted) {
    const prev = run[run.length - 1];
    const gap = prev ? p.key.cy - prev.key.cy : 0;
    run = prev && gap >= MIN_ROW_GAP && gap <= MAX_ROW_GAP ? [...run, p] : [p];
    if (run.length > best.length) best = run;
  }
  return best;
}

/** Placed keys by their distance from this hand's outer edge. */
function placeHand<K extends { cx: number }>(keys: K[], hand: Hand): { key: K; d: number }[] {
  const xs = keys.map((k) => k.cx);
  const edge = hand === 'L' ? Math.min(...xs) : Math.max(...xs);
  return keys.map((key) => ({ key, d: hand === 'L' ? key.cx - edge : edge - key.cx }));
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/**
 * The finger columns of one hand: runs of three or more unrotated keys at one distance from the
 * outer edge. A run that starts below where most columns end is a thumb cluster drawn upright.
 */
function columnRuns<K extends { cx: number; cy: number; h: number; rotation: number }>(placed: { key: K; d: number }[]): { key: K; d: number }[][] {
  const clusters: { key: K; d: number }[][] = [];
  for (const p of placed.filter((p) => !p.key.rotation && p.key.h >= MIN_KEY_HEIGHT).sort((a, b) => a.d - b.d)) {
    const last = clusters[clusters.length - 1];
    if (last && p.d - last[last.length - 1].d < COLUMN_TOLERANCE) last.push(p);
    else clusters.push([p]);
  }
  const runs = clusters.map(longestRun).filter((r) => r.length >= 3);
  if (!runs.length) return runs;
  const bottom = median(runs.map((r) => r[r.length - 1].key.cy));
  return runs.filter((r) => r[0].key.cy <= bottom);
}

/**
 * Whether either hand has too few finger columns to read as columns: a regular keyboard cut in
 * half, whose rows are staggered. Such a board is read, and guessed, row by row.
 */
export function rowStaggered(keys: { hand: Hand; cx: number; cy: number; h: number; rotation: number }[]): boolean {
  return (['L', 'R'] as Hand[]).some((hand) => {
    const own = keys.filter((k) => k.hand === hand);
    return own.length > 0 && columnRuns(placeHand(own, hand)).length < MIN_COLUMNS;
  });
}

function mostCommon(xs: number[]): number {
  const counts = new Map<number, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

function inferHand(keys: PhysicalKey[], hand: Hand, out: Map<string, InferredPos>) {
  if (!keys.length) return;
  const placed: Placed[] = placeHand(keys, hand);
  const runs = columnRuns(placed);
  if (runs.length < MIN_COLUMNS && inferRows(placed, hand, out)) return;
  if (!runs.length) {
    for (const p of placed) out.set(p.key.id, UNREAD(hand));
    return;
  }
  const rowCount = mostCommon(runs.map((r) => r.length));
  const rowNames = ROWS_BY_COUNT[rowCount] ?? ROWS_BY_COUNT[4];
  const columns = runs.map((r) => r.slice(0, rowCount));
  const fingers: Finger[] = fingersFor(columns.length);
  const indexHome = fingers.indexOf('index');
  const full = columns.filter((c) => c.length === rowCount);
  const meanD = (c: Placed[]) => c.reduce((s, p) => s + p.d, 0) / c.length;
  const nearestFull = (d: number) => full.reduce((a, b) => (Math.abs(meanD(b) - d) < Math.abs(meanD(a) - d) ? b : a));
  const nearestRow = (p: Placed) => {
    const ref = nearestFull(p.d);
    let best = 0;
    ref.forEach((q, i) => {
      if (Math.abs(q.key.cy - p.key.cy) < Math.abs(ref[best].key.cy - p.key.cy)) best = i;
    });
    return Math.min(best, rowNames.length - 1);
  };

  const main = new Set<string>();
  columns.forEach((c, col) => {
    for (const p of c) {
      main.add(p.key.id);
      const r = c.length === rowCount ? c.indexOf(p) : nearestRow(p);
      out.set(p.key.id, { hand, row: rowNames[Math.min(r, rowNames.length - 1)], col, finger: fingers[col], inner: col > indexHome });
    }
  });

  const outer = meanD(columns[0]);
  const innerD = meanD(columns[columns.length - 1]);
  const bottomOf = (d: number) => {
    const c = columns.reduce((a, b) => (Math.abs(meanD(b) - d) < Math.abs(meanD(a) - d) ? b : a));
    return Math.max(...c.map((p) => p.key.cy));
  };
  const leftovers = placed.filter((p) => !main.has(p.key.id));
  const thumbs = leftovers.filter((p) => p.key.rotation || p.key.cy > bottomOf(p.d) + THUMB_DROP).sort((a, b) => a.d - b.d);
  thumbs.forEach((p, i) => out.set(p.key.id, { hand, row: 'thumb', col: i + 1, finger: 'thumb', inner: false }));
  for (const p of leftovers) {
    if (out.has(p.key.id)) continue;
    const row = rowNames[nearestRow(p)];
    // keys beyond the inner column cross toward the other half; keys beyond the outer one belong to the pinky
    if (p.d > innerD) out.set(p.key.id, { hand, row, col: columns.length, finger: 'index', inner: true });
    else if (p.d < outer) out.set(p.key.id, { hand, row, col: 0, finger: 'pinky', inner: false });
    else {
      const col = columns.reduce((best, c, i) => (Math.abs(meanD(c) - p.d) < Math.abs(meanD(columns[best]) - p.d) ? i : best), 0);
      out.set(p.key.id, { hand, row, col, finger: fingers[col], inner: col > indexHome });
    }
  }
}

/** Where a key goes when its half cannot be read: every key on one finger, which setup then shows as unread. */
const UNREAD = (hand: Hand): InferredPos => ({ hand, row: 'home', col: 0, finger: 'index', inner: false });

/** Fingers by column, counted as on the standard keyboard: 5 is the inner index column, 0 the key outside the pinky letters. */
const rowFinger = (col: number): Finger => (col <= 1 ? 'pinky' : col === 2 ? 'ring' : col === 3 ? 'middle' : 'index');

/**
 * A regular keyboard cut in half, row by row. Its letter rows begin, on the inner side, with five
 * letter-sized keys: the lowest such row is the bottom row, the three above it home, top and
 * number, anything higher (function keys) extra, and the rows below are thumb rows. Keys are
 * counted from the inner edge, as the halves split between T and Y, G and H, B and N; the number
 * row sits half a key left of the top row on a regular keyboard, so it is counted from the top
 * row's key below its right half. Columns match the standard keyboard's: T is 5, Q 1, Tab 0,
 * and keys further out go below 0. False when there are no letter rows to read.
 */
function inferRows(placed: Placed[], hand: Hand, out: Map<string, InferredPos>): boolean {
  const rows: Placed[][] = [];
  for (const p of placed.filter((p) => !p.key.rotation).sort((a, b) => a.key.cy - b.key.cy)) {
    const last = rows[rows.length - 1];
    if (last && p.key.cy - last[0].key.cy < ROW_TOLERANCE) last.push(p);
    else rows.push([p]);
  }
  // a key alone between rows (an ISO Enter) joins the nearer row, the lower one on a tie
  const mean = (r: Placed[]) => r.reduce((t, p) => t + p.key.cy, 0) / r.length;
  const full = rows.filter((r) => r.length >= 3);
  for (const r of rows.filter((r) => r.length < 3 && full.length)) {
    for (const p of r) full.reduce((a, b) => (Math.abs(mean(b) - p.key.cy) <= Math.abs(mean(a) - p.key.cy) ? b : a)).push(p);
  }
  rows.splice(0, rows.length, ...(full.length ? full : rows));
  for (const r of rows) r.sort((a, b) => b.d - a.d); // inner edge first
  const letterRow = (r: Placed[]) => r.length >= INNER_LETTERS && r.slice(0, INNER_LETTERS).every((p) => p.key.w === 1);
  const bottom = rows.findLastIndex(letterRow);
  if (bottom < 0) return false;
  const names: RowName[] = ['bottom', 'home', 'top', 'number'];
  const inward = hand === 'L' ? 1 : -1;
  const thumbs: Placed[] = placed.filter((p) => p.key.rotation);
  rows.forEach((r, i) => {
    if (i > bottom) return thumbs.push(...r);
    const row = names[bottom - i] ?? 'extra';
    const top = rows[bottom - 2];
    const start = row === 'number' && top ? 5 + Math.round((r[0].key.cx + 0.5 - top[0].key.cx) * inward) : 5;
    r.forEach((p, n) => {
      const col = start - n;
      out.set(p.key.id, { hand, row, col, finger: rowFinger(col), inner: col >= 5 });
    });
  });
  thumbs.sort((a, b) => a.d - b.d).forEach((p, i) => out.set(p.key.id, { hand, row: 'thumb', col: i + 1, finger: 'thumb', inner: false }));
  return true;
}

/**
 * Hand, row, column and finger for each key of a Vial layout, from key positions alone.
 * A first guess: setup shows it for the person to confirm.
 */
export function inferKeyPos(keys: PhysicalKey[], matrixRows: number): Map<string, InferredPos> {
  const hands = splitHands(keys, matrixRows);
  const out = new Map<string, InferredPos>();
  for (const hand of ['L', 'R'] as Hand[]) inferHand(keys.filter((k) => hands.get(k.id) === hand), hand, out);
  return out;
}
