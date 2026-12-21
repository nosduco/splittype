import { expect, test } from 'vitest';
import { testBoard } from '../test/board';
import { ch } from '../test/strokes';
import { createEngine } from '../typing/engine';
import { confusionDrill, slipsFromResults, type Slip } from './drill';

const board = testBoard();
const keys = ['a', 's', 'd', 'f', 'j', 'k', 'l', ';'];

test('first-press technique slips only: no retries, no rollover', () => {
  const e = createEngine(board, 'stop', ['ask'], { strictShift: false, idleMs: 5000 });
  const rs = ['a', 'd', 'd', 's', 'j', 'k'].map((c) => e.apply(ch(c))).filter((r) => r !== null);
  expect(slipsFromResults(rs, 4)).toEqual([
    { expected: 's', typed: 'd', line: 4 },
    { expected: 'k', typed: 'j', line: 4 },
  ]);
});

test('a pair that slips twice within the last 5 lines becomes the drill, either direction', () => {
  const slips: Slip[] = [
    { expected: 'k', typed: 'j', line: 3 },
    { expected: 'j', typed: 'k', line: 6 },
    { expected: 'd', typed: 's', line: 6 },
  ];
  expect(confusionDrill(slips, 7, keys)).toEqual(['j', 'k']);
  expect(confusionDrill(slips, 9, keys)).toBeNull();
  expect(confusionDrill(slips.slice(2), 7, keys)).toBeNull();
});

test('no drill for a pair that uses a locked key', () => {
  const slips: Slip[] = [
    { expected: 'j', typed: 'h', line: 1 },
    { expected: 'j', typed: 'h', line: 2 },
  ];
  expect(confusionDrill(slips, 3, keys)).toBeNull();
});
