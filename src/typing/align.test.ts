import { describe, expect, test } from 'vitest';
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

// Final review item 2: a substitution does not put the text out of step.
test('a substitution realigns when the next stroke lands on its own target', () => {
  const r = labels('something', s('somrthing'), true);
  expect(r.map((x) => x.label)).toEqual([null, null, null, 'wrong-finger', null, null, null, null, null]);
  expect(r.map((x) => x.correct)).toEqual([true, true, true, false, true, true, true, true, true]);
});
test('a real misalignment still cascades and is relabeled skipped at commit', () => {
  const r = labels('committee', s('comittee'), true);
  expect(r[3].label).toBe('skipped');
  expect(r.slice(4).every((x) => x.label === 'cascade' && !x.correct)).toBe(true);
});

describe('back in step after two wrong letters', () => {
  const rights = (target: string, typed: string) => labelWord(board, target, s(typed), true).map((x) => x.correct);
  test('two right letters in a row on their own places end the run', () => {
    // sp for so: the rest of the word is where it belongs
    expect(rights('something', 'spnething')).toEqual([true, false, false, true, true, true, true, true, true]);
    expect(rights('because', 'nrcause')).toEqual([false, false, true, true, true, true, true]);
  });
  test('a wrong letter that repeats the one before does not cost the rest of the word', () => {
    expect(rights('search', 'seerch')).toEqual([true, true, false, true, true, true]);
  });
  test('a right pair is not taken for a swap', () => {
    expect(labelWord(board, 'hello', s('xyllo'), true).map((x) => x.label)).toEqual([expect.any(String), 'cascade', null, null, null]);
  });
  test('a letter too many still puts the rest out of step', () => {
    expect(rights('between', 'beetween')).toEqual([true, true, false, false, false, false, false, false]);
  });
});
