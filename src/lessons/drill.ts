import type { StrokeResult } from '../typing/engine';
import { isSpatial } from '../typing/types';

/** A first-press technique error: the finger that fired instead of the one that should have. */
export interface Slip {
  expected: string;
  typed: string;
  line: number;
}

export const DRILL_WINDOW_LINES = 5;
export const DRILL_MIN_SLIPS = 2;

const isLetter = (c: string | null): c is string => c !== null && /^[a-z]$/.test(c);

/** First wrong press at each position, technique labels only (rollover is a timing slip, not a confusion). */
export function slipsFromResults(results: StrokeResult[], line: number): Slip[] {
  const out: Slip[] = [];
  let prev: StrokeResult | null = null;
  for (const r of results) {
    if (r.stroke.kind !== 'char') continue;
    const retry = prev !== null && !prev.correct && prev.wordIndex === r.wordIndex && prev.pos === r.pos;
    prev = r;
    if (r.correct || retry || !isSpatial(r.label) || r.label === 'rollover') continue;
    const expected = r.expected?.toLowerCase() ?? null;
    const typed = r.stroke.ch?.toLowerCase() ?? null;
    if (isLetter(expected) && isLetter(typed) && expected !== typed) out.push({ expected, typed, line });
  }
  return out;
}

/**
 * The pair of keys to contrast in the next lines: the pair (either direction) that slipped at least
 * DRILL_MIN_SLIPS times in the last DRILL_WINDOW_LINES lines, both keys unlocked. Most frequent wins,
 * then most recent.
 */
export function confusionDrill(slips: Slip[], currentLine: number, keys: string[]): [string, string] | null {
  const unlocked = new Set(keys);
  const counts = new Map<string, { n: number; last: number }>();
  for (const s of slips) {
    if (s.line < currentLine - DRILL_WINDOW_LINES || !unlocked.has(s.expected) || !unlocked.has(s.typed)) continue;
    const id = [s.expected, s.typed].sort().join('');
    const c = counts.get(id) ?? { n: 0, last: -Infinity };
    c.n++;
    c.last = Math.max(c.last, s.line);
    counts.set(id, c);
  }
  let best: [string, { n: number; last: number }] | null = null;
  for (const entry of counts) {
    if (entry[1].n < DRILL_MIN_SLIPS) continue;
    if (!best || entry[1].n > best[1].n || (entry[1].n === best[1].n && entry[1].last > best[1].last)) best = entry;
  }
  return best ? [best[0][0], best[0][1]] : null;
}
