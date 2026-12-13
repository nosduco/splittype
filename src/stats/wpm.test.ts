import { expect, test } from 'vitest';
import { testBoard } from '../test/board';
import { ch } from '../test/strokes';
import { createEngine, type CommittedWord } from '../typing/engine';
import type { Stroke } from '../typing/types';
import { activeMs, chunkStats } from './wpm';

const board = testBoard();
const flags = { partial: false, cold: false };

/** Types `typed[i]` for target `words[i]`, 1200 ms per stroke. '<' is Backspace. */
function run(words: string[], typed: string[] = words): { committed: CommittedWord[]; firstT: number } {
  const e = createEngine(board, 'free', words, { strictShift: false, idleMs: 5000 });
  let t = 10_000;
  for (const w of typed) {
    for (const c of `${w} `) {
      t += 1200;
      const stroke: Stroke =
        c === '<' ? { t, code: 'Backspace', kind: 'backspace', ch: null, shiftSide: 'none' } : ch(c, 'none', t);
      e.apply(stroke);
    }
  }
  return { committed: e.view().committed, firstT: 11_200 };
}

test('active time skips idle gaps', () => {
  expect(activeMs([0, 1000, 2000, 10000, 11000], 5000)).toBe(3000);
});

test('net and raw wpm', () => {
  const { committed, firstT } = run(Array(10).fill('aaaa'));
  const s = chunkStats(committed, board, 5000, firstT - 1200, flags);
  expect(s.netWpm).toBeCloseTo(10);
  expect(s.rawWpm).toBeCloseTo(10);
  expect(s.accuracy).toBe(1);
});

test('corrected errors count against accuracy', () => {
  const typed = ['ax<aaa', ...Array(9).fill('aaaa')];
  const { committed } = run(Array(10).fill('aaaa'), typed);
  const s = chunkStats(committed, board, 5000, null, flags);
  expect(s.accuracy).toBeCloseTo(50 / 51);
  expect(s.corrected).toBe(1);
  expect(s.uncorrected).toBe(0);
});

test('worst finger needs 10 attempts', () => {
  const nine = run([...Array(9).fill('q'), ...Array(3).fill('jjjj')], [...Array(9).fill('w'), ...Array(3).fill('jjjj')]);
  expect(chunkStats(nine.committed, board, 5000, null, flags).worstFinger).toBeNull();
  const ten = run(Array(10).fill('q'), Array(10).fill('w'));
  expect(chunkStats(ten.committed, board, 5000, null, flags).worstFinger).toBe('pinky');
});

test('worstKeys ranks by error count', () => {
  const { committed } = run(['e', 'e', 'e', 'r'], ['d', 'd', 'd', 'f']);
  expect(chunkStats(committed, board, 5000, null, flags).worstKeys).toEqual(['e', 'r']);
});
