import { expect, test } from 'vitest';
import { posInfo } from './geometry';

test.each([
  ['2,1', 'L', 'home', 1, 'pinky'],
  ['2,0', 'L', 'home', 0, 'pinky'],
  ['1,2', 'L', 'top', 2, 'ring'],
  ['7,3', 'R', 'home', 3, 'middle'],
  ['8,5', 'R', 'bottom', 5, 'index'],
  ['4,5', 'L', 'home', 6, 'index'],
  ['9,0', 'R', 'number', 6, 'index'],
  ['4,4', 'L', 'thumb', 4, 'thumb'],
  ['9,3', 'R', 'thumb', 3, 'thumb'],
])('posInfo %s', (id, hand, row, col, finger) => {
  const [r, c] = id.split(',').map(Number);
  expect(posInfo(r, c)).toMatchObject({ id, matrixRow: r, matrixCol: c, hand, row, col, finger });
});
