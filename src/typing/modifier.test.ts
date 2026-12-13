import { describe, expect, test } from 'vitest';
import { attemptsFromResults } from '../stats/keystats';
import { testBoard } from '../test/board';
import { ch } from '../test/strokes';
import { createEngine } from './engine';
import { describeResult } from './TextView';

// Final review item 1: the right key with the wrong Shift or layer is not a technique error of the letter.
const board = testBoard();
const opts = { strictShift: false, idleMs: 5000 };

describe('right key, wrong Shift or layer', () => {
  test('free mode: missing Shift has no spatial label and says so', () => {
    const e = createEngine(board, 'free', ['The'], opts);
    const r = e.apply(ch('t'))!;
    expect(r).toMatchObject({ correct: false, label: null });
    expect(describeResult(r)).toBe('missed Shift');
  });
  test('stop mode: missing Shift on a capital', () => {
    const e = createEngine(board, 'stop', ['A'], opts);
    const r = e.apply(ch('a'))!;
    expect(r).toMatchObject({ correct: false, label: null });
    expect(describeResult(r)).toBe('missed Shift');
  });
  test('stop mode: base layer instead of the layer char', () => {
    const e = createEngine(board, 'stop', ['='], opts);
    const r = e.apply(ch('-'))!;
    expect(r).toMatchObject({ correct: false, label: null });
    expect(describeResult(r)).toBe('wrong layer');
  });
  test('Caps Lock or a held Shift on a lowercase letter', () => {
    const e = createEngine(board, 'stop', ['t'], opts);
    const r = e.apply({ ...ch('t'), ch: 'T' })!;
    expect(r).toMatchObject({ correct: false, label: null });
    expect(describeResult(r)).toBe('Shift or Caps Lock on');
  });
  test('counts against the shift pseudo-key only, never the letter', () => {
    const e = createEngine(board, 'stop', ['A'], opts);
    const rs = [e.apply(ch('a'))!, e.apply(ch('A', 'R'))!];
    expect(attemptsFromResults(rs, 'stop').map((a) => [a.key, a.sample.correct])).toEqual([['shift', false]]);
    const f = createEngine(board, 'free', ['The'], opts);
    for (const c of 'the ') f.apply(ch(c));
    const fa = attemptsFromResults(f.view().committed[0].results, 'free');
    expect(fa.map((a) => [a.key, a.sample.correct])).toEqual([
      ['shift', false],
      ['h', true],
      ['e', true],
    ]);
  });
});
