import { expect, test } from 'vitest';
import { resolveChar } from '../board/keymap';
import { testBoard } from '../test/board';
import { classifySpatial } from './classify';

const board = testBoard();
const k = (c: string) => resolveChar(board, c)!.key;

test('wrong hand, with crossed-the-gap for inner columns', () => {
  expect(classifySpatial(k('b'), k('n'), 'n', null)).toEqual({ label: 'wrong-hand', crossedGap: true });
  expect(classifySpatial(k('a'), k('l'), 'l', null)).toEqual({ label: 'wrong-hand', crossedGap: false });
});
test('reach miss: same finger, other row or other column of its pair', () => {
  expect(classifySpatial(k('e'), k('d'), 'd', null).label).toBe('reach-miss');
  expect(classifySpatial(k('f'), k('g'), 'g', null).label).toBe('reach-miss');
});
test('wrong finger: same row', () => {
  expect(classifySpatial(k('x'), k('z'), 'z', null).label).toBe('wrong-finger');
});
test('stray: other finger and other row', () => {
  expect(classifySpatial(k('e'), k('f'), 'f', null).label).toBe('stray');
});
test('rollover: typed the next expected char', () => {
  expect(classifySpatial(k('h'), k('e'), 'e', 'e').label).toBe('rollover');
});
