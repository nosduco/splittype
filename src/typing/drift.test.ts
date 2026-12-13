import { expect, test } from 'vitest';
import { resolveChar } from '../board/keymap';
import { testBoard } from '../test/board';
import { classifySpatial } from './classify';
import { markDrift } from './drift';

const board = testBoard();
const k = (c: string) => resolveChar(board, c)!.key;
const e = (exp: string, typed: string) => ({
  correct: false,
  label: classifySpatial(k(exp), k(typed), typed, null).label,
  expectedKey: k(exp),
  typedKey: k(typed),
});
const ok = { correct: true, label: null, expectedKey: null, typedKey: null };

test('two same-offset errors in a row flag drift', () => {
  expect(markDrift([e('a', 's'), e('s', 'd')])).toEqual([false, true]);
});
test('up to 2 correct strokes between still counts', () => {
  expect(markDrift([e('a', 's'), ok, ok, e('s', 'd')])).toEqual([false, false, false, true]);
});
test('3 correct strokes between breaks the run', () => {
  expect(markDrift([e('a', 's'), ok, ok, ok, e('s', 'd')])).toEqual([false, false, false, false, false]);
});
test('opposite offsets are not drift', () => {
  expect(markDrift([e('s', 'd'), e('d', 's')])).toEqual([false, false]);
});
test('other-hand errors are not drift', () => {
  expect(markDrift([e('a', 'l'), e('s', ';')])).toEqual([false, false]);
});
