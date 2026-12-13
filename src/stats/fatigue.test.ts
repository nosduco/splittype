import { expect, test } from 'vitest';
import { fatigued, sessionErrorRates } from './fatigue';

test('recent error rate clearly above the session best', () => {
  expect(fatigued([0.02, 0.02, 0.05, 0.06], 2)).toBe(true);
  expect(fatigued([0.02, 0.02, 0.025, 0.03], 2)).toBe(false);
  expect(fatigued([0.05], 2)).toBe(false);
});

// Final review item 5: after a perfect line or chunk, errors still inside the accuracy target are not fatigue.
test('recent errors inside the target allowance never count as fatigue', () => {
  expect(fatigued([0, 0.03, 0.03, 0.03], 3, 0.05)).toBe(false);
  expect(fatigued([0, 0.06, 0.07, 0.08], 3, 0.05)).toBe(true);
});

test('endless fatigue uses only full chunks of the current session, oldest first', () => {
  const c = (sessionId: string, accuracy: number, partial: boolean) => ({ sessionId, accuracy, partial });
  // chunks arrive newest first
  const r = sessionErrorRates([c('s', 0.9, false), c('s', 1, true), c('s', 0.97, false), c('old', 0.5, false)], 's');
  expect(r).toHaveLength(2);
  expect(r[0]).toBeCloseTo(0.03);
  expect(r[1]).toBeCloseTo(0.1);
});
