import { expect, test } from 'vitest';
import { fatigued } from './fatigue';

test('recent error rate clearly above the session best', () => {
  expect(fatigued([0.02, 0.02, 0.05, 0.06], 2)).toBe(true);
  expect(fatigued([0.02, 0.02, 0.025, 0.03], 2)).toBe(false);
  expect(fatigued([0.05], 2)).toBe(false);
});
