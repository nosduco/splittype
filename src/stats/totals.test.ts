import { expect, test } from 'vitest';
import type { StrokeRow } from '../db/repo';
import { mulberry32 } from '../content/rng';
import { localDate } from '../app/days';
import type { Label } from '../typing/types';
import { addStrokes, type DayTotals } from './totals';

const NOON = new Date(2026, 11, 10, 12).getTime();
const LABELS: Label[] = ['wrong-hand', 'reach-miss', 'wrong-finger', 'stray', 'rollover', 'wrong-key', 'extra', 'cascade'];

/** Made-up keystrokes over five days, with every kind of label and flag. */
function strokes(n: number): StrokeRow[] {
  const rng = mulberry32(3);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rng() * xs.length)];
  return Array.from({ length: n }, (_, i) => {
    const correct = rng() < 0.8;
    const expected = pick([...'asdfjkl;', null]);
    return {
      id: i + 1,
      t: NOON + Math.floor((i / n) * 5) * 86400000 + i,
      mode: 'free',
      sessionId: 's',
      target: 'x',
      pos: 0,
      expected,
      typed: correct ? expected : pick([...'asdf']),
      kind: rng() < 0.05 ? 'backspace' : 'char',
      code: 'x',
      shiftSide: 'none',
      latencyMs: rng() < 0.1 ? null : Math.floor(rng() * 400),
      correct,
      label: correct ? null : pick([...LABELS, null as unknown as Label]),
      sameHandShift: rng() < 0.05,
      drift: rng() < 0.05,
    } satisfies StrokeRow;
  });
}

test('counting in pieces gives the same totals as counting at once', () => {
  const all = strokes(1000);
  let pieces: DayTotals[] = [];
  for (let i = 0; i < all.length; i += 37) pieces = addStrokes(pieces, all.slice(i, i + 37));
  expect(pieces).toEqual(addStrokes([], all));
  expect(pieces).toHaveLength(5);
});

test('totals agree with the keystrokes they came from', () => {
  const all = strokes(1000);
  const totals = addStrokes([], all);
  const sum = (f: (d: DayTotals) => number) => totals.reduce((n, d) => n + f(d), 0);
  expect(sum((d) => d.labels['wrong-hand'] ?? 0)).toBe(all.filter((r) => !r.correct && r.label === 'wrong-hand').length);
  expect(sum((d) => d.labels.drift ?? 0)).toBe(all.filter((r) => r.drift).length);
  const correctA = all.filter((r) => r.kind === 'char' && r.expected === 'a' && r.correct);
  expect(sum((d) => d.chars.a?.correct ?? 0)).toBe(correctA.length);
  expect(sum((d) => d.chars.a?.latencyMs ?? 0)).toBe(correctA.reduce((n, r) => n + (r.latencyMs ?? 0), 0));
  expect(totals.map((d) => d.date)).toEqual([...new Set(all.map((r) => localDate(r.t)))]);
});

test('the totals given are not changed', () => {
  const [first, second] = [strokes(100), strokes(100)];
  const before = addStrokes([], first);
  const copy = structuredClone(before);
  addStrokes(before, second);
  expect(before).toEqual(copy);
});
