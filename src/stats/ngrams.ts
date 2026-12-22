import { resolveChar, type Board } from '../board/keymap';
import { WORDS } from '../content/words';
import type { StrokeRow } from '../db/repo';

export interface NgramLatency {
  mean: number;
  count: number;
}

export const MIN_NGRAM_COUNT = 20;
/** Only combinations found in this many of the most common words are worth a drill: az and gv hardly occur. */
const MIN_COMMON_WORDS = 15;
const COMMON = 2000;
const SAME_FINGER_WEIGHT = 1.5;
const PINKY_WEIGHT = 1.25;

const isLetter = (c: string | null): c is string => c !== null && /^[a-z]$/i.test(c);

/**
 * Latency of each n-gram: consecutive correct char strokes in the same target, letters only.
 * The n-gram's latency is the sum of the latencies of its strokes after the first.
 */
export function ngramLatencies(rows: StrokeRow[], n: 2 | 3): Map<string, NgramLatency> {
  const sums = new Map<string, { total: number; count: number }>();
  const run: StrokeRow[] = [];
  const reset = () => (run.length = 0);
  for (const r of rows) {
    if (r.kind !== 'char') continue;
    const prev = run[run.length - 1];
    const continues = prev && prev.target === r.target && prev.sessionId === r.sessionId && r.pos === prev.pos + 1;
    if (!r.correct || !isLetter(r.expected)) {
      reset();
      continue;
    }
    if (!continues) reset();
    run.push(r);
    if (run.length < n) continue;
    const gram = run.slice(-n);
    const lat = gram.slice(1).map((g) => g.latencyMs);
    if (lat.some((l) => l === null)) continue;
    const key = gram.map((g) => g.expected!.toLowerCase()).join('');
    const s = sums.get(key) ?? { total: 0, count: 0 };
    s.total += lat.reduce((a, b) => a! + b!, 0)!;
    s.count += 1;
    sums.set(key, s);
  }
  return new Map([...sums].map(([k, s]) => [k, { mean: s.total / s.count, count: s.count }]));
}

const commonGrams = new Map<string, boolean>();
function isCommon(gram: string): boolean {
  let known = commonGrams.get(gram);
  if (known === undefined) {
    known = WORDS.slice(0, COMMON).filter((w) => w.includes(gram)).length >= MIN_COMMON_WORDS;
    commonGrams.set(gram, known);
  }
  return known;
}

export function slowestNgrams(lat: Map<string, NgramLatency>, board: Board, count: number): string[] {
  const scored: [string, number][] = [];
  for (const [gram, { mean, count: n }] of lat) {
    if (n < MIN_NGRAM_COUNT || !isCommon(gram)) continue;
    const keys = [...gram].map((c) => resolveChar(board, c)?.key ?? null);
    if (keys.some((k) => k === null)) continue;
    let sameFinger = false;
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1]!;
      const b = keys[i]!;
      if (a.id !== b.id && a.hand === b.hand && a.finger === b.finger) sameFinger = true;
    }
    const pinky = keys.some((k) => k!.finger === 'pinky');
    // Per transition, so bigrams and trigrams compare on the same scale.
    const perTransition = mean / (gram.length - 1);
    scored.push([gram, perTransition * (sameFinger ? SAME_FINGER_WEIGHT : 1) * (pinky ? PINKY_WEIGHT : 1)]);
  }
  return scored
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([g]) => g);
}
