import { localDate } from '../app/days';
import type { StrokeRow } from '../db/repo';
import { isSpatial, type Label } from '../typing/types';

export type DayCounts = Partial<Record<Label | 'drift' | 'sameHandShift', number>>;

/** Tries at one character. Speed comes from the correct ones that have a latency. */
export interface CharTotals {
  attempts: number;
  correct: number;
  latencyMs: number;
  timed: number;
}

/** One day of keystrokes as counts: what Stats draws, without reading every keystroke again. */
export interface DayTotals {
  date: string;
  /** The last keystroke counted (its id): newer ones are still to be counted. */
  upTo: number;
  labels: DayCounts;
  /** By the character that was expected. */
  chars: Record<string, CharTotals>;
  /** Mix-ups: expected character, then the one typed. */
  pairs: Record<string, Record<string, number>>;
}

/** The day totals with more keystrokes counted in, oldest day first. The totals given are not changed. */
export function addStrokes(totals: DayTotals[], rows: StrokeRow[]): DayTotals[] {
  const days = new Map(totals.map((d) => [d.date, d]));
  const own = new Set<string>();
  for (const r of rows) {
    const date = localDate(r.t);
    let day = days.get(date);
    if (!day || !own.has(date)) {
      day = day ? structuredClone(day) : { date, upTo: 0, labels: {}, chars: {}, pairs: {} };
      days.set(date, day);
      own.add(date);
    }
    count(day, r);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function count(day: DayTotals, r: StrokeRow): void {
  day.upTo = Math.max(day.upTo, r.id ?? 0);
  const bump = (k: keyof DayCounts) => (day.labels[k] = (day.labels[k] ?? 0) + 1);
  if (!r.correct && r.label) bump(r.label);
  if (r.drift) bump('drift');
  if (r.sameHandShift) bump('sameHandShift');

  if (r.expected === null) return;
  // the wrong finger or key, not a slip in timing or order
  const mixUp = !r.correct && r.label !== null && isSpatial(r.label) && r.label !== 'rollover';
  if (r.kind === 'char' && (r.correct || mixUp)) {
    const c = (day.chars[r.expected] ??= { attempts: 0, correct: 0, latencyMs: 0, timed: 0 });
    c.attempts++;
    if (r.correct) {
      c.correct++;
      if (r.latencyMs !== null) {
        c.latencyMs += r.latencyMs;
        c.timed++;
      }
    }
  }
  if (mixUp && r.typed !== null) {
    const typed = (day.pairs[r.expected] ??= {});
    typed[r.typed] = (typed[r.typed] ?? 0) + 1;
  }
}
