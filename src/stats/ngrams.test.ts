import { expect, test } from 'vitest';
import type { StrokeRow } from '../db/repo';
import { testBoard } from '../test/board';
import { ngramLatencies, slowestNgrams } from './ngrams';

const board = testBoard();
let t = 0;
function word(target: string, latencies: (number | null)[]): StrokeRow[] {
  return [...target].map((c, i) => ({
    t: (t += 100),
    mode: 'free',
    sessionId: 's',
    target,
    pos: i,
    expected: c,
    typed: c,
    kind: 'char',
    code: 'x',
    shiftSide: 'none',
    latencyMs: latencies[i],
    correct: true,
    label: null,
    sameHandShift: false,
    drift: false,
  }));
}

test('bigram latency from consecutive correct strokes in the same target', () => {
  const rows = [...word('the', [null, 200, 150]), ...word('the', [null, 300, 150])];
  expect(ngramLatencies(rows, 2).get('th')).toEqual({ mean: 250, count: 2 });
  expect(ngramLatencies(rows, 3).get('the')).toEqual({ mean: 400, count: 2 });
});

test('a wrong stroke breaks the chain', () => {
  const rows = word('the', [null, 200, 150]);
  rows[1] = { ...rows[1], correct: false };
  expect(ngramLatencies(rows, 2).get('th')).toBeUndefined();
});

test('same-finger and pinky bigrams rank first at equal speed', () => {
  const lat = new Map([
    ['th', { mean: 200, count: 20 }],
    ['ed', { mean: 200, count: 20 }],
    ['io', { mean: 200, count: 4 }],
  ]);
  expect(slowestNgrams(lat, board, 2)).toEqual(['ed', 'th']);
});

// Final review item 6: trigrams and bigrams compare per transition.
test('trigrams rank by time per transition, so a slow same-finger bigram still wins', () => {
  const lat = new Map([
    ['ed', { mean: 250, count: 20 }],
    ['the', { mean: 400, count: 20 }],
    ['and', { mean: 400, count: 20 }],
    ['ing', { mean: 400, count: 20 }],
  ]);
  expect(slowestNgrams(lat, board, 3)[0]).toBe('ed');
});

test('rare combinations and ones with few samples are not picked, however slow', () => {
  const lat = new Map([
    ['az', { mean: 900, count: 40 }],
    ['gv', { mean: 900, count: 40 }],
    ['ed', { mean: 800, count: 19 }],
    ['th', { mean: 200, count: 40 }],
  ]);
  expect(slowestNgrams(lat, board, 3)).toEqual(['th']);
});
