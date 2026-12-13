import { isModifierMiss, type StrokeResult } from '../typing/engine';
import { isSpatial } from '../typing/types';

export interface KeySample {
  t: number;
  correct: boolean;
  latencyMs: number | null;
}

export interface KeyStat {
  char: string;
  samples: KeySample[];
}

export type KeyStatus = 'locked' | 'learning' | 'graduated';


export const WINDOW = 30;
export const MIN_ATTEMPTS = 20;
export const SHIFT_KEY = 'shift';

export function statKey(expected: string): string {
  return /^[A-Z]$/.test(expected) ? expected.toLowerCase() : expected;
}

export function addAttempt(stat: KeyStat, s: KeySample): KeyStat {
  return { char: stat.char, samples: [...stat.samples, s].slice(-WINDOW) };
}

export function keyAccuracy(stat: KeyStat): number {
  if (!stat.samples.length) return 0;
  return stat.samples.filter((s) => s.correct).length / stat.samples.length;
}

export function keyWpm(stat: KeyStat): number | null {
  const lat = stat.samples.filter((s) => s.correct && s.latencyMs !== null).map((s) => s.latencyMs!);
  if (!lat.length) return null;
  return 12000 / (lat.reduce((a, b) => a + b, 0) / lat.length);
}

/** Accuracy first; speed only counts once accuracy holds. */
export function isGraduated(stat: KeyStat | undefined, targetWpm: number, targetAcc: number): boolean {
  if (!stat || stat.samples.length < MIN_ATTEMPTS) return false;
  if (keyAccuracy(stat) < targetAcc) return false;
  return (keyWpm(stat) ?? 0) >= targetWpm;
}

export function keyStatus(
  char: string,
  unlocked: Set<string> | null,
  stats: Map<string, KeyStat>,
  targetWpm: number,
  targetAcc: number,
): KeyStatus {
  if (unlocked !== null && !unlocked.has(char)) return 'locked';
  return isGraduated(stats.get(char), targetWpm, targetAcc) ? 'graduated' : 'learning';
}

type Attempt = { key: string; sample: KeySample };

export function attemptsFromResults(results: StrokeResult[], mode: 'free' | 'stop'): Attempt[] {
  const out: Attempt[] = [];
  const push = (r: StrokeResult, correct: boolean, latencyMs: number | null) => {
    if (r.expected === null || r.expected === ' ') return;
    // A modifier slip on the right key counts against Shift, not against the letter.
    if (correct || !isModifierMiss(r)) out.push({ key: statKey(r.expected), sample: { t: r.stroke.t, correct, latencyMs } });
    if (r.shifted) {
      out.push({ key: SHIFT_KEY, sample: { t: r.stroke.t, correct: correct && !r.sameHandShift, latencyMs } });
    }
  };
  const chars = results.filter((r) => r.stroke.kind === 'char');

  if (mode === 'stop') {
    let i = 0;
    while (i < chars.length) {
      const first = chars[i];
      let j = i;
      while (j + 1 < chars.length && !chars[j].correct && chars[j + 1].wordIndex === first.wordIndex && chars[j + 1].pos === first.pos) j++;
      push(first, first.correct, first.correct ? first.latencyMs : null);
      i = j + 1;
    }
    return out;
  }

  for (const r of chars) {
    if (r.correct) push(r, true, r.latencyMs);
    else if ((isSpatial(r.label) && r.label !== 'rollover') || isModifierMiss(r)) push(r, false, null);
  }
  return out;
}
