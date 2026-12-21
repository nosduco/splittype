import { describe, expect, test } from 'vitest';
import type { ChunkRow, StrokeRow } from '../db/repo';
import { testBoard } from '../test/board';
import type { Label } from '../typing/types';
import { confusionPairs, fingerTable, keyHeat, labelsByDay, wpmByDay } from './aggregate';
import { addAttempt, type KeyStat } from './keystats';
import { addStrokes, type DayTotals } from './totals';

const board = testBoard();
const DAY1 = new Date(2026, 11, 12, 10).getTime();
const DAY2 = new Date(2026, 11, 13, 10).getTime();

function row(expected: string, typed: string, opts: { label?: Label | null; t?: number; latencyMs?: number | null; drift?: boolean; sameHandShift?: boolean } = {}): StrokeRow {
  const correct = expected === typed;
  return {
    t: opts.t ?? DAY1,
    mode: 'free',
    sessionId: 's',
    target: expected,
    pos: 0,
    expected,
    typed,
    kind: 'char',
    code: 'x',
    shiftSide: 'none',
    latencyMs: opts.latencyMs ?? (correct ? 300 : null),
    correct,
    label: correct ? null : (opts.label ?? 'stray'),
    sameHandShift: opts.sameHandShift ?? false,
    drift: opts.drift ?? false,
  };
}

/** The daily totals of some keystrokes, counted in one go. */
const totals = (rows: StrokeRow[]): DayTotals[] => addStrokes([], rows);

const rows: StrokeRow[] = [
  row('b', 'n', { label: 'wrong-hand' }),
  row('b', 'n', { label: 'wrong-hand' }),
  row('b', 'n', { label: 'wrong-hand', drift: true }),
  row('x', 'z', { label: 'wrong-finger' }),
  row('t', 'h', { label: 'extra' }), // sequence label: not a confusion pair
  row('a', 'a'),
  row('a', 'a'),
  row('a', 'a', { sameHandShift: true }),
  row('q', 'a', { label: 'reach-miss', t: DAY2 }),
];

describe('aggregate', () => {
  test('confusion pairs: spatial labels only, most frequent first', () => {
    expect(confusionPairs(totals(rows), 2)).toEqual([
      { expected: 'b', typed: 'n', count: 3 },
      { expected: 'x', typed: 'z', count: 1 },
    ]);
  });
  test('finger table: attempts, accuracy and speed per finger and hand', () => {
    expect(fingerTable(totals(rows), board).find((f) => f.finger === 'pinky' && f.hand === 'L')).toMatchObject({
      attempts: 4,
      accuracy: 0.75,
      wpm: 40,
    });
  });
  test('labels by day, with flags', () => {
    const days = labelsByDay(totals(rows));
    expect(days.map((d) => d.date)).toEqual(['2026-12-12', '2026-12-13']);
    expect(days[0].counts['wrong-hand']).toBe(3);
    expect(days[0].counts.drift).toBe(1);
    expect(days[0].counts.sameHandShift).toBe(1);
    expect(days[1].counts['reach-miss']).toBe(1);
  });
  test('net WPM by day, weighted by active time, with the cold line', () => {
    const chunk = (netWpm: number, cold: boolean): ChunkRow =>
      ({ netWpm, cold, activeMs: 60000, endedAt: DAY1, sessionId: 's' }) as ChunkRow;
    expect(wpmByDay([chunk(25, true), chunk(35, false)])).toEqual([{ date: '2026-12-12', netWpm: 30, coldNetWpm: 25 }]);
  });
  test('key heat: worst key is 1, by key id', () => {
    const stat = (char: string, wrong: number, latency = 300): KeyStat => {
      let s: KeyStat = { char, samples: [] };
      for (let i = 0; i < 10; i++) s = addAttempt(s, { t: i, correct: i >= wrong, latencyMs: i >= wrong ? latency : null });
      return s;
    };
    const stats = new Map([
      ['a', stat('a', 4)],
      ['s', stat('s', 2, 600)],
      ['d', stat('d', 0)],
    ]);
    const errors = keyHeat(stats, board, 'errors');
    expect(errors.get('2,1')).toBe(1);
    expect(errors.get('2,2')).toBeCloseTo(0.5);
    expect(errors.get('2,3')).toBe(0);
    expect(keyHeat(stats, board, 'speed').get('2,2')).toBe(1);
  });
});

test('rollover is not a confusion pair', () => {
  expect(confusionPairs(totals([row('t', 'h', { label: 'rollover' })]), 5)).toEqual([]);
});
