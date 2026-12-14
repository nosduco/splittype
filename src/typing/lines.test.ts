import { expect, test } from 'vitest';
import { lineStarts, visibleLines } from './lines';

test('packs words greedily into lines of at most N characters, a space after each word', () => {
  // "aaa bbb " = 8, "ccc" would make 12 > 10
  expect(lineStarts(['aaa', 'bbb', 'ccc', 'dd', 'e'], 10)).toEqual([0, 2]);
});

test('a word longer than the line gets a line of its own', () => {
  expect(lineStarts(['aa', 'bbbbbbbbbbbbbb', 'cc'], 10)).toEqual([0, 1, 2]);
});

test('appending words never moves a word that is already laid out', () => {
  const words = ['the', 'quick', 'brown', 'fox', 'jumps', 'over', 'the', 'lazy', 'dog'];
  const before = lineStarts(words, 16);
  const after = lineStarts([...words, 'and', 'then', 'some', 'more'], 16);
  expect(after.slice(0, before.length - 1)).toEqual(before.slice(0, -1));
});

test('shows the first lines until the cursor reaches the second, then keeps one line behind it', () => {
  const starts = [0, 5, 10, 15, 20];
  expect(visibleLines(starts, 3, 3)).toEqual([0, 3]);
  expect(visibleLines(starts, 7, 3)).toEqual([0, 3]);
  expect(visibleLines(starts, 12, 3)).toEqual([1, 4]);
  expect(visibleLines(starts, 22, 3)).toEqual([3, 5]);
});
