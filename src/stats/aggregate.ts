import { localDate } from '../app/days';
import type { Finger, Hand } from '../board/geometry';
import { resolveChar, type Board } from '../board/keymap';
import type { ChunkRow, StrokeRow } from '../db/repo';
import { isSpatial, type Label } from '../typing/types';
import { keyAccuracy, type KeyStat } from './keystats';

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

/** A stroke that counts as an attempt at its expected key: correct, or a technique (spatial) error. */
const isAttempt = (r: StrokeRow) =>
  r.kind === 'char' && r.expected !== null && (r.correct || (r.label !== null && isSpatial(r.label) && r.label !== 'rollover'));

const meanLatencyWpm = (lat: number[]) => (lat.length ? 12000 / (lat.reduce((a, b) => a + b, 0) / lat.length) : null);

export interface FingerRow {
  finger: Finger;
  hand: Hand;
  attempts: number;
  accuracy: number;
  wpm: number | null;
}

export function fingerTable(rows: StrokeRow[], board: Board): FingerRow[] {
  const acc = new Map<string, { attempts: number; correct: number; lat: number[] }>();
  for (const r of rows) {
    if (!isAttempt(r)) continue;
    const key = resolveChar(board, r.expected!)?.key;
    if (!key) continue;
    const id = `${key.hand}:${key.finger}`;
    const a = acc.get(id) ?? { attempts: 0, correct: 0, lat: [] };
    a.attempts++;
    if (r.correct) {
      a.correct++;
      if (r.latencyMs !== null) a.lat.push(r.latencyMs);
    }
    acc.set(id, a);
  }
  return FINGER_ORDER.map(([hand, finger]) => {
    const a = acc.get(`${hand}:${finger}`) ?? { attempts: 0, correct: 0, lat: [] };
    return { hand, finger, attempts: a.attempts, accuracy: a.attempts ? a.correct / a.attempts : 0, wpm: meanLatencyWpm(a.lat) };
  });
}

export function confusionPairs(rows: StrokeRow[], n: number): { expected: string; typed: string; count: number }[] {
  const counts = new Map<string, { expected: string; typed: string; count: number }>();
  for (const r of rows) {
    if (r.correct || !isSpatial(r.label) || r.label === 'rollover' || r.expected === null || r.typed === null) continue;
    const id = `${r.expected}\u0000${r.typed}`;
    const c = counts.get(id) ?? { expected: r.expected, typed: r.typed, count: 0 };
    c.count++;
    counts.set(id, c);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, n);
}

export type DayCounts = Partial<Record<Label | 'drift' | 'sameHandShift', number>>;

export function labelsByDay(rows: StrokeRow[]): { date: string; counts: DayCounts }[] {
  const days = new Map<string, DayCounts>();
  const bump = (date: string, k: keyof DayCounts) => {
    const c = days.get(date) ?? {};
    c[k] = (c[k] ?? 0) + 1;
    days.set(date, c);
  };
  for (const r of rows) {
    const date = localDate(r.t);
    if (!r.correct && r.label) bump(date, r.label);
    if (r.drift) bump(date, 'drift');
    if (r.sameHandShift) bump(date, 'sameHandShift');
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, counts]) => ({ date, counts }));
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
