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
function longestRun(col: Placed[]): Placed[] {
  const sorted = [...col].sort((a, b) => a.key.cy - b.key.cy);
  let best: Placed[] = [];
  let run: Placed[] = [];
  for (const p of sorted) {
    const prev = run[run.length - 1];
    const gap = prev ? p.key.cy - prev.key.cy : 0;
    run = prev && gap >= MIN_ROW_GAP && gap <= MAX_ROW_GAP ? [...run, p] : [p];
    if (run.length > best.length) best = run;
  }
  return best;
}

function mostCommon(xs: number[]): number {
  const counts = new Map<number, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

function inferHand(keys: PhysicalKey[], hand: Hand, out: Map<string, InferredPos>) {
  if (!keys.length) return;
  const xs = keys.map((k) => k.cx);
  const edge = hand === 'L' ? Math.min(...xs) : Math.max(...xs);
  const placed: Placed[] = keys.map((key) => ({ key, d: hand === 'L' ? key.cx - edge : edge - key.cx }));

  // columns from unrotated keys, by distance from the outer edge
  const clusters: Placed[][] = [];
  for (const p of placed.filter((p) => !p.key.rotation).sort((a, b) => a.d - b.d)) {
    const last = clusters[clusters.length - 1];
    if (last && p.d - last[last.length - 1].d < COLUMN_TOLERANCE) last.push(p);
    else clusters.push([p]);
  }
  const runs = clusters.map(longestRun).filter((r) => r.length >= 3);
  if (!runs.length) {
    for (const p of placed) out.set(p.key.id, { hand, row: 'home', col: 0, finger: 'index', inner: false });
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
