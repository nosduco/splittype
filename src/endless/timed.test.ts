import { expect, test } from 'vitest';
import type { TestRow } from '../db/repo';
import { createEngine } from '../typing/engine';
import { s } from '../test/strokes';
import { testBoard } from '../test/board';
import { bestFor, contentLabel, modeLabel, testResult, TEST_MODES } from './timed';

const board = testBoard();

function run(words: string[], typed: string) {
  const engine = createEngine(board, 'free', words, { strictShift: false, idleMs: 5000 });
  for (const st of s(typed)) engine.apply(st);
  const v = engine.view();
  const pending = engine.pending();
  return {
    committed: v.committed,
    pending: pending.length ? { target: v.words[v.wordIndex], buffer: v.buffer, results: pending } : null,
  };
}

test('the modes are time 15 30 60 then words 25 50 100', () => {
  expect(TEST_MODES.map(modeLabel)).toEqual(['time 15', 'time 30', 'time 60', 'words 25', 'words 50', 'words 100']);
});

test('a time test counts committed words and spaces over the full time', () => {
  const r = testResult({ ...run(['the', 'the', 'the'], 'the the '), durationMs: 30000, board, idleMs: 5000 });
  expect(r.netWpm).toBeCloseTo(3.2);
});

test('the unfinished word counts its correct letters only', () => {
  const r = testResult({ ...run(['the', 'there'], 'the thx'), durationMs: 60000, board, idleMs: 5000 });
  expect(r.netWpm).toBeCloseTo(1.2);
  expect(r.rawWpm).toBeCloseTo(1.4);
  expect(r.accuracy).toBeCloseTo(6 / 7);
});

test('a finished last word counts without a space', () => {
  const r = testResult({ ...run(['the', 'the'], 'the the'), durationMs: 60000, board, idleMs: 5000 });
  expect(r.netWpm).toBeCloseTo(7 / 5);
});

test('zero duration gives zero speed', () => {
  const r = testResult({ ...run(['the'], 'th'), durationMs: 0, board, idleMs: 5000 });
  expect(r.netWpm).toBe(0);
  expect(r.rawWpm).toBe(0);
});

test('bestFor ignores other modes and runs under the accuracy floor', () => {
  const row = (mode: TestRow['mode'], n: number, netWpm: number, accuracy: number): TestRow => ({
    mode, n, netWpm, rawWpm: netWpm, accuracy, labels: {}, sameHandShift: 0, drift: 0, worstKeys: [], worstFinger: null,
    durationMs: 30000, activeMs: 30000, endedAt: netWpm, sessionId: 's',
  });
  const rows = [row('time', 30, 60, 0.9), row('time', 30, 50, 0.97), row('words', 25, 80, 0.99)];
  expect(bestFor(rows, { kind: 'time', n: 30 }, 0.95)?.netWpm).toBe(50);
  expect(bestFor(rows, { kind: 'time', n: 60 }, 0.95)).toBeNull();
});

const OFF = { capitals: false, punctuation: false, numbers: false, code: false };

test('contentLabel names the options that are on', () => {
  expect(contentLabel({ ...OFF, punctuation: true, numbers: true })).toBe(' + punctuation, numbers');
  expect(contentLabel({ ...OFF, capitals: true, code: true })).toBe(' + caps, code');
  expect(contentLabel(OFF)).toBe('');
  expect(contentLabel(undefined)).toBe('');
});

test('bestFor keeps content apart and counts old rows as plain', () => {
  const base: TestRow = {
    mode: 'time', n: 30, netWpm: 60, rawWpm: 60, accuracy: 0.99, labels: {}, sameHandShift: 0, drift: 0, worstKeys: [], worstFinger: null,
    durationMs: 30000, activeMs: 30000, endedAt: 1, sessionId: 's',
  };
  const rows: TestRow[] = [base, { ...base, netWpm: 40, endedAt: 2, content: { ...OFF, punctuation: true } }];
  const mode = { kind: 'time', n: 30 } as const;
  expect(bestFor(rows, mode, 0.95)?.netWpm).toBe(60);
  expect(bestFor(rows, mode, 0.95, OFF)?.netWpm).toBe(60);
  expect(bestFor(rows, mode, 0.95, { ...OFF, punctuation: true })?.netWpm).toBe(40);
});
