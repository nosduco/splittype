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

/**
 * Letters and the punctuation of the letter lessons are learned at a speed. Numbers, symbols and
 * Shift are learned on accuracy alone: they are slower to type and rarely come in a row.
 */
export const needsSpeed = (key: string): boolean => /^[a-z,.;'/]$/.test(key);

export function addAttempt(stat: KeyStat, s: KeySample): KeyStat {
  return { char: stat.char, samples: [...stat.samples, s].slice(-WINDOW) };
}

export function keyAccuracy(stat: KeyStat): number {
  if (!stat.samples.length) return 0;
  return stat.samples.filter((s) => s.correct).length / stat.samples.length;
}

/** The most one press counts for: a hesitation is slow, but a pause to look away is not thirty slow presses. */
const MAX_LATENCY_MS = 1500;

export function keyWpm(stat: KeyStat): number | null {
  const lat = stat.samples.filter((s) => s.correct && s.latencyMs !== null).map((s) => Math.min(s.latencyMs!, MAX_LATENCY_MS));
  if (!lat.length) return null;
  return 12000 / (lat.reduce((a, b) => a + b, 0) / lat.length);
}

const STALE_MS = 7 * 86400000;
const FRESH_PRESSES = 3;

/** Hardly pressed in the last week, so what the samples say may no longer hold. */
export function isStale(stat: KeyStat | undefined, now: number): boolean {
  return (stat?.samples.filter((s) => now - s.t < STALE_MS).length ?? 0) < FRESH_PRESSES;
}

/** A graduated key keeps its status until it drops this far under the accuracy target... */
export const KEEP_ACCURACY_MARGIN = 0.05;
/** ...or under this share of the speed target. One slip in 30 must not undo a key. */
export const KEEP_SPEED_RATIO = 0.8;

/** What a key needs to count as learned: the targets, or the lower keep lines once it graduated before. */
export const graduationLines = (targetWpm: number, targetAcc: number, wasGraduated: boolean) =>
  wasGraduated ? { wpm: targetWpm * KEEP_SPEED_RATIO, accuracy: targetAcc - KEEP_ACCURACY_MARGIN } : { wpm: targetWpm, accuracy: targetAcc };

/**
 * Accuracy first; speed only counts once accuracy holds. A key that graduated before
 * (`wasGraduated`) only loses it below the keep lines, so graduation does not flap.
 */
export function isGraduated(stat: KeyStat | undefined, targetWpm: number, targetAcc: number, wasGraduated = false): boolean {
  if (!stat || stat.samples.length < MIN_ATTEMPTS) return false;
  const needs = graduationLines(needsSpeed(stat.char) ? targetWpm : 0, targetAcc, wasGraduated);
  // tiny epsilon: 0.95 - 0.05 is 0.8999999999999999 in floating point
  if (keyAccuracy(stat) < needs.accuracy - 1e-9) return false;
  return (keyWpm(stat) ?? 0) >= needs.wpm - 1e-9;
}

export function keyStatus(
  char: string,
  unlocked: Set<string> | null,
  stats: Map<string, KeyStat>,
  targetWpm: number,
  targetAcc: number,
  everGraduated: Set<string> = new Set(),
): KeyStatus {
  if (unlocked !== null && !unlocked.has(char)) return 'locked';
  return isGraduated(stats.get(char), targetWpm, targetAcc, everGraduated.has(char)) ? 'graduated' : 'learning';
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
    // a letter pressed twice says nothing about the letter that was next
    const tries = chars.filter((r) => r.label !== 'extra');
    let i = 0;
    while (i < tries.length) {
      const first = tries[i];
      let j = i;
      while (j + 1 < tries.length && !tries[j].correct && tries[j + 1].wordIndex === first.wordIndex && tries[j + 1].pos === first.pos) j++;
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
