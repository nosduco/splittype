import type { Board } from '../board/keymap';
import type { TestRow } from '../db/repo';
import type { TestMode } from '../settings/settings';
import { chunkStats } from '../stats/wpm';
import type { CommittedWord, StrokeResult } from '../typing/engine';

export const TEST_MODES: TestMode[] = [
  { kind: 'time', n: 15 },
  { kind: 'time', n: 30 },
  { kind: 'time', n: 60 },
  { kind: 'words', n: 25 },
  { kind: 'words', n: 50 },
  { kind: 'words', n: 100 },
];

export const modeLabel = (m: TestMode): string => `${m.kind} ${m.n}`;

export const sameMode = (a: TestMode | null, b: TestMode | null): boolean =>
  a === null || b === null ? a === b : a.kind === b.kind && a.n === b.n;

/** The word being typed when the test ended. */
export interface Pending {
  target: string;
  buffer: string;
  results: StrokeResult[];
}

/** Letters of the buffer that match the target in place. */
function correctPrefix(p: Pending): number {
  let n = 0;
  for (let i = 0; i < p.buffer.length; i++) if (p.buffer[i] === p.target[i]) n++;
  return n;
}

/**
 * A test's numbers. Speed is over the test's duration (not active time). The unfinished word counts
 * its correct letters, and its untyped letters are not errors.
 */
export function testResult(a: {
  committed: CommittedWord[];
  pending: Pending | null;
  durationMs: number;
  board: Board;
  idleMs: number;
}): Omit<TestRow, 'id' | 'mode' | 'n' | 'sessionId'> {
  const { committed, pending, durationMs, board, idleMs } = a;
  const last = pending?.results[pending.results.length - 1]?.stroke.t;
  const words: CommittedWord[] = pending
    ? [
        ...committed,
        {
          target: pending.target,
          typed: pending.buffer,
          correctChars: correctPrefix(pending),
          uncorrected: 0,
          results: pending.results,
          endedAt: last ?? committed[committed.length - 1]?.endedAt ?? 0,
        },
      ]
    : committed;
  const base = chunkStats(words, board, idleMs, null, { partial: false, cold: false });
  const net = committed.reduce((s, w) => s + w.correctChars + 1, 0) + (pending ? correctPrefix(pending) : 0);
  const raw = words.reduce((s, w) => s + w.results.filter((r) => r.stroke.kind === 'char').length, 0);
  const minutes = durationMs / 60000;
  const wpm = (chars: number) => (minutes > 0 ? chars / 5 / minutes : 0);
  const allT = words.flatMap((w) => w.results.map((r) => r.stroke.t));
  return {
    netWpm: wpm(net),
    rawWpm: wpm(raw),
    accuracy: base.accuracy,
    labels: base.labels,
    sameHandShift: base.sameHandShift,
    drift: base.drift,
    worstKeys: base.worstKeys,
    worstFinger: base.worstFinger,
    durationMs,
    activeMs: base.activeMs,
    endedAt: allT.length ? Math.max(...allT) : 0,
  };
}

/** The fastest finished test of a mode at or above the accuracy floor. */
export function bestFor(rows: TestRow[], mode: TestMode, minAccuracy: number): TestRow | null {
  let best: TestRow | null = null;
  for (const r of rows) {
    if (r.mode !== mode.kind || r.n !== mode.n || r.accuracy < minAccuracy) continue;
    if (!best || r.netWpm > best.netWpm) best = r;
  }
  return best;
}
