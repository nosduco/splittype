import { expect, test } from 'vitest';
import { MissedQueue } from './missed';

test('a missed word comes back after the delay, once', () => {
  const q = new MissedQueue(2);
  q.push('flask', 0);
  expect(q.due(1, () => true, 3)).toEqual([]);
  expect(q.due(2, () => true, 3)).toEqual(['flask']);
  expect(q.due(3, () => true, 3)).toEqual([]);
});

test('duplicates are dropped', () => {
  const q = new MissedQueue(2);
  q.push('x', 0);
  q.push('x', 0);
  expect(q.due(5, () => true, 3)).toEqual(['x']);
});

test('a word that is not accepted stays queued', () => {
  const q = new MissedQueue(2);
  q.push('y', 0);
  expect(q.due(5, (w) => w !== 'y', 3)).toEqual([]);
  expect(q.due(6, () => true, 3)).toEqual(['y']);
});
