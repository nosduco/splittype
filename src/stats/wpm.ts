import type { Finger } from '../board/geometry';
import { resolveChar, type Board } from '../board/keymap';
import type { CommittedWord, StrokeResult } from '../typing/engine';
import { isSpatial, type Label } from '../typing/types';

export interface ChunkStats {
  words: number;
  netWpm: number;
  rawWpm: number;
  accuracy: number;
  corrected: number;
  uncorrected: number;
  labels: Partial<Record<Label, number>>;
  sameHandShift: number;
  drift: number;
  crossedGap: number;
  worstKeys: string[];
  worstFinger: Finger | null;
  activeMs: number;
  startedAt: number;
  endedAt: number;
  partial: boolean;
  cold: boolean;
}

const MIN_FINGER_ATTEMPTS = 10;

/** Sum of gaps between consecutive times, skipping gaps longer than idleMs. */
export function activeMs(times: number[], idleMs: number): number {
  let total = 0;
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    if (gap <= idleMs) total += gap;
  }
  return total;
}

/** Wrong char strokes that were later deleted from the word. */
function correctedIn(word: CommittedWord): number {
  const stack: StrokeResult[] = [];
  const deleted: StrokeResult[] = [];
  for (const r of word.results) {
    if (r.stroke.kind === 'backspace') {
      const d = stack.pop();
      if (d) deleted.push(d);
    } else if (r.stroke.kind === 'clear-word') {
      deleted.push(...stack.splice(0));
    } else if (r.expected !== ' ') {
      stack.push(r);
    }
  }
  return deleted.filter((r) => !r.correct).length;
}

/** A wrong stroke that says something about the expected key (not an out-of-step stroke). */
function attributable(r: StrokeResult): boolean {
  return r.label === null || isSpatial(r.label);
}

export function chunkStats(
  words: CommittedWord[],
  board: Board,
  idleMs: number,
  prevT: number | null,
  flags: { partial: boolean; cold: boolean },
): ChunkStats {
  const all = words.flatMap((w) => w.results);
  const chars = all.filter((r) => r.stroke.kind === 'char');
  const times = all.map((r) => r.stroke.t);
  const active = activeMs(prevT === null ? times : [prevT, ...times], idleMs);
  const minutes = active / 60000;
  const correctChars = words.reduce((s, w) => s + w.correctChars + 1, 0);
  const wpm = (n: number) => (minutes > 0 ? n / 5 / minutes : 0);

  const labels: Partial<Record<Label, number>> = {};
  const keyErrors = new Map<string, { errors: number; latency: number[] }>();
  const fingers = new Map<Finger, { attempts: number; errors: number }>();

  for (const r of chars) {
    if (r.label) labels[r.label] = (labels[r.label] ?? 0) + 1;
    if (r.expected === null || r.expected === ' ' || !attributable(r)) continue;
    const key = r.expected.toLowerCase();
    const k = keyErrors.get(key) ?? { errors: 0, latency: [] };
    if (!r.correct) k.errors++;
    if (r.latencyMs !== null) k.latency.push(r.latencyMs);
    keyErrors.set(key, k);
    const finger = (r.expectedKey ?? resolveChar(board, r.expected)?.key)?.finger;
    if (finger) {
      const f = fingers.get(finger) ?? { attempts: 0, errors: 0 };
      f.attempts++;
      if (!r.correct) f.errors++;
      fingers.set(finger, f);
    }
  }

  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const worstKeys = [...keyErrors.entries()]
    .filter(([, v]) => v.errors > 0)
    .sort((a, b) => b[1].errors - a[1].errors || mean(b[1].latency) - mean(a[1].latency))
    .slice(0, 3)
    .map(([k]) => k);

  let worstFinger: Finger | null = null;
  let worstRate = 0;
  for (const [finger, f] of fingers) {
    if (f.attempts < MIN_FINGER_ATTEMPTS) continue;
    const rate = f.errors / f.attempts;
    if (rate > worstRate) {
      worstRate = rate;
      worstFinger = finger;
    }
  }

  return {
    words: words.length,
    netWpm: wpm(correctChars),
    rawWpm: wpm(chars.length),
    accuracy: chars.length ? chars.filter((r) => r.correct).length / chars.length : 1,
    corrected: words.reduce((s, w) => s + correctedIn(w), 0),
    uncorrected: words.reduce((s, w) => s + w.uncorrected, 0),
    labels,
    sameHandShift: chars.filter((r) => r.sameHandShift).length,
    drift: chars.filter((r) => r.drift).length,
    crossedGap: chars.filter((r) => r.crossedGap).length,
    worstKeys,
    worstFinger,
    activeMs: active,
    startedAt: times[0] ?? 0,
    endedAt: words[words.length - 1]?.endedAt ?? 0,
    partial: flags.partial,
    cold: flags.cold,
  };
}
