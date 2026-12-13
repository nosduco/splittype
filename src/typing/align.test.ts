import { expect, test } from 'vitest';
import { testBoard } from '../test/board';
import { BS, s } from '../test/strokes';
import { labelWord } from './align';
import type { Stroke } from './types';

const board = testBoard();
const labels = (target: string, strokes: Stroke[], committed: boolean) => labelWord(board, target, strokes, committed);

test('a clean word is all correct', () => {
  expect(labels('the', s('the'), true).map((x) => x.correct)).toEqual([true, true, true]);
});
test('transposition', () => {
  expect(labels('the', s('teh'), true).map((x) => x.label)).toEqual([null, 'transposition', 'transposition']);
});
test('doubled letter is extra, then cascade', () => {
  expect(labels('and', s('annd'), true).map((x) => x.label)).toEqual([null, null, 'extra', 'cascade']);
});
test('skipped letter at commit', () => {
  expect(labels('the', s('te'), true).map((x) => x.label)).toEqual([null, 'skipped']);
});
test('only the first error of a run gets a spatial label', () => {
  expect(labels('the', s('tqqq'), true).map((x) => x.label)).toEqual([null, 'wrong-hand', 'cascade', 'cascade']);
});
test('backspace realigns; the fixed error keeps its label', () => {
  const fixed = labels('the', [...s('to'), BS(), ...s('he')], true);
  expect(fixed.map((x) => [x.correct, x.label])).toEqual([
    [true, null],
    [false, 'stray'],
    [true, null],
    [true, null],
  ]);
});
test('typing past the end is extra, then cascade', () => {
  expect(labels('the', s('theab'), true).map((x) => x.label)).toEqual([null, null, null, 'extra', 'cascade']);
});
