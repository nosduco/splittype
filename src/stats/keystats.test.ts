import { describe, expect, test } from 'vitest';
import { testBoard } from '../test/board';
import { ch } from '../test/strokes';
import { createEngine } from '../typing/engine';
import { addAttempt, attemptsFromResults, isGraduated, keyStatus, keyWpm, type KeyStat } from './keystats';

const board = testBoard();
const opts = { strictShift: false, idleMs: 5000 };

function stat(n: number, { latency, wrong = 0 }: { latency: number; wrong?: number }): KeyStat {
  let s: KeyStat = { char: 'a', samples: [] };
  for (let i = 0; i < n; i++) s = addAttempt(s, { t: i, correct: i >= wrong, latencyMs: i >= wrong ? latency : null });
  return s;
}

describe('graduation', () => {
  test('speed from mean latency of correct samples', () => {
    expect(keyWpm(stat(20, { latency: 300 }))).toBeCloseTo(40);
  });
  test('needs 20 attempts, 95% accuracy, then target speed', () => {
    expect(isGraduated(stat(20, { latency: 300 }), 35, 0.95)).toBe(true);
    expect(isGraduated(stat(19, { latency: 300 }), 35, 0.95)).toBe(false);
    expect(isGraduated(stat(30, { latency: 300, wrong: 2 }), 35, 0.95)).toBe(false);
    expect(isGraduated(stat(30, { latency: 400 }), 35, 0.95)).toBe(false);
  });
  test('keeps the last 30 samples', () => {
    expect(stat(40, { latency: 300 }).samples).toHaveLength(30);
  });
});

describe('attemptsFromResults', () => {
  test('stop mode: one attempt per expected char, success only if first press correct', () => {
    const e = createEngine(board, 'stop', ['as'], opts);
    const rs = [e.apply(ch('d'))!, e.apply(ch('a'))!, e.apply(ch('s'))!];
    const a = attemptsFromResults(rs, 'stop');
    expect(a.map((x) => [x.key, x.sample.correct])).toEqual([
      ['a', false],
      ['s', true],
    ]);
  });
  test('free mode: cascade and sequence-labelled strokes are not attempts', () => {
    const e = createEngine(board, 'free', ['the'], opts);
    for (const c of 'tqqq ') e.apply(ch(c));
    const a = attemptsFromResults(e.view().committed[0].results, 'free');
    expect(a.map((x) => [x.key, x.sample.correct])).toEqual([
      ['t', true],
      ['h', false],
    ]);
  });
  test('shifted chars also feed the shift pseudo-key, correct only with the right Shift', () => {
    const e = createEngine(board, 'stop', ['A'], opts);
    const a = attemptsFromResults([e.apply(ch('A', 'L'))!], 'stop');
    expect(a.map((x) => [x.key, x.sample.correct])).toEqual([
      ['a', true],
      ['shift', false],
    ]);
  });
});

describe('graduation sticks once earned', () => {
  test('keeps it down to 5 points under the accuracy target and 80% of the speed target', () => {
    expect(isGraduated(stat(30, { latency: 300, wrong: 2 }), 35, 0.95, false)).toBe(false);
    expect(isGraduated(stat(30, { latency: 300, wrong: 3 }), 35, 0.95, true)).toBe(true);
    expect(isGraduated(stat(30, { latency: 300, wrong: 4 }), 35, 0.95, true)).toBe(false);
    expect(isGraduated(stat(30, { latency: 400 }), 35, 0.95, true)).toBe(true);
    expect(isGraduated(stat(30, { latency: 450 }), 35, 0.95, true)).toBe(false);
  });
  test('key status uses the graduated-before set', () => {
    const stats = new Map([['a', stat(30, { latency: 300, wrong: 3 })]]);
    expect(keyStatus('a', null, stats, 35, 0.95)).toBe('learning');
    expect(keyStatus('a', null, stats, 35, 0.95, new Set(['a']))).toBe('graduated');
  });
});

test('a long pause counts as a hesitation, not as many slow presses', () => {
  let s: KeyStat = { char: 'a', samples: [] };
  for (let i = 0; i < 28; i++) s = addAttempt(s, { t: i, correct: true, latencyMs: 200 });
  for (let i = 0; i < 2; i++) s = addAttempt(s, { t: 100 + i, correct: true, latencyMs: 4500 });
  // two stops of 4.5 s count 1.5 s each: 12000 / ((28 * 200 + 2 * 1500) / 30)
  expect(keyWpm(s)).toBeCloseTo(41.86, 1);
  expect(isGraduated(s, 35, 0.95, true)).toBe(true);
});
