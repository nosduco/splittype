import { localDate } from '../app/days';
import type { Finger, Hand } from '../board/geometry';
import { resolveChar, type Board } from '../board/keymap';
import type { ChunkRow } from '../db/repo';
import { keyAccuracy, type KeyStat } from './keystats';
import type { CharTotals, DayCounts, DayTotals } from './totals';

const FINGER_ORDER: [Hand, Finger][] = [
  ['L', 'pinky'],
  ['L', 'ring'],
  ['L', 'middle'],
  ['L', 'index'],
  ['L', 'thumb'],
  ['R', 'thumb'],
  ['R', 'index'],
  ['R', 'middle'],
  ['R', 'ring'],
  ['R', 'pinky'],
];

export interface FingerRow {
  finger: Finger;
  hand: Hand;
  attempts: number;
  accuracy: number;
  wpm: number | null;
}

export function fingerTable(totals: DayTotals[], board: Board): FingerRow[] {
  const sums = new Map<string, CharTotals>();
  for (const day of totals) {
    for (const [char, c] of Object.entries(day.chars)) {
      const key = resolveChar(board, char)?.key;
      if (!key) continue;
      const id = `${key.hand}:${key.finger}`;
      const a = sums.get(id) ?? { attempts: 0, correct: 0, latencyMs: 0, timed: 0 };
      a.attempts += c.attempts;
      a.correct += c.correct;
      a.latencyMs += c.latencyMs;
      a.timed += c.timed;
      sums.set(id, a);
    }
  }
  return FINGER_ORDER.map(([hand, finger]) => {
    const a = sums.get(`${hand}:${finger}`);
    if (!a) return { hand, finger, attempts: 0, accuracy: 0, wpm: null };
    return { hand, finger, attempts: a.attempts, accuracy: a.correct / a.attempts, wpm: a.timed ? 12000 / (a.latencyMs / a.timed) : null };
  });
}

export function confusionPairs(totals: DayTotals[], n: number): { expected: string; typed: string; count: number }[] {
  const counts = new Map<string, { expected: string; typed: string; count: number }>();
  for (const day of totals) {
    for (const [expected, typedCounts] of Object.entries(day.pairs)) {
      for (const [typed, count] of Object.entries(typedCounts)) {
        const id = `${expected}\u0000${typed}`;
        const c = counts.get(id) ?? { expected, typed, count: 0 };
        c.count += count;
        counts.set(id, c);
      }
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, n);
}

/** Remarks on a stroke that has a label of its own, or was right. */
const REMARKS = new Set<keyof DayCounts>(['drift', 'sameHandShift']);

/** The days that have anything to show, with each kind of error per 100 keys typed that day. */
export function labelsByDay(totals: DayTotals[]): { date: string; per100: DayCounts }[] {
  return totals
    .filter((d) => Object.keys(d.labels).length > 0)
    .map((d) => {
      const labels = Object.entries(d.labels) as [keyof DayCounts, number][];
      const right = Object.values(d.chars).reduce((n, c) => n + c.correct, 0);
      const wrong = labels.reduce((n, [k, v]) => (REMARKS.has(k) ? n : n + v), 0);
      const keys = Math.max(1, right + wrong);
      return { date: d.date, per100: Object.fromEntries(labels.map(([k, v]) => [k, (100 * v) / keys])) };
    });
}

export function wpmByDay(chunks: ChunkRow[]): { date: string; netWpm: number; coldNetWpm: number | null }[] {
  const days = new Map<string, { all: [number, number]; cold: [number, number] }>();
  for (const c of chunks) {
    if (c.activeMs <= 0) continue;
    const date = localDate(c.endedAt);
    const d = days.get(date) ?? { all: [0, 0], cold: [0, 0] };
    d.all[0] += c.netWpm * c.activeMs;
    d.all[1] += c.activeMs;
    if (c.cold) {
      d.cold[0] += c.netWpm * c.activeMs;
      d.cold[1] += c.activeMs;
    }
    days.set(date, d);
  }
  return [...days]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => ({ date, netWpm: d.all[0] / d.all[1], coldNetWpm: d.cold[1] ? d.cold[0] / d.cold[1] : null }));
}

/** 0..1 per key id: error rate relative to the worst key, or mean latency scaled from fastest to slowest. */
export function keyHeat(stats: Map<string, KeyStat>, board: Board, mode: 'errors' | 'speed'): Map<string, number> {
  const raw = new Map<string, number>();
  for (const [char, stat] of stats) {
    if (!stat.samples.length) continue;
    const key = resolveChar(board, char)?.key;
    if (!key) continue;
    let v: number | null;
    if (mode === 'errors') {
      v = 1 - keyAccuracy(stat);
    } else {
      const lat = stat.samples.filter((s) => s.correct && s.latencyMs !== null).map((s) => s.latencyMs!);
      v = lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : null;
    }
    if (v === null) continue;
    raw.set(key.id, Math.max(raw.get(key.id) ?? -Infinity, v));
  }
  const values = [...raw.values()];
  const max = Math.max(...values);
  const min = mode === 'errors' ? 0 : Math.min(...values);
  const span = max - min;
  return new Map([...raw].map(([id, v]) => [id, span > 0 ? (v - min) / span : 0]));
}
