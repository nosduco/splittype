import { describe, expect, test } from 'vitest';
import { resolveChar } from '../board/keymap';
import { testBoard } from '../test/board';
import { CODE_SNIPPETS } from './codesnippets';
import { createEndlessSource, type EndlessOptions } from './endlessgen';
import { mulberry32 } from './rng';
import { WORDS } from './words';

const board = testBoard();
const OFF: EndlessOptions = { capitals: false, punctuation: false, numbers: false, code: false };
const src = (o: Partial<EndlessOptions>, seed = 1) => createEndlessSource({ ...OFF, ...o }, mulberry32(seed));
const allToggleCombos: EndlessOptions[] = Array.from({ length: 16 }, (_, i) => ({
  capitals: !!(i & 1),
  punctuation: !!(i & 2),
  numbers: !!(i & 4),
  code: !!(i & 8),
}));

describe('words', () => {
  test('frequency list loaded and clean', () => {
    expect(WORDS.length).toBeGreaterThan(5000);
    expect(WORDS.slice(0, 10)).toContain('the');
    expect(WORDS.every((w) => /^[a-z]+$/.test(w))).toBe(true);
  });
});

describe('endless source', () => {
  test('default stream is lowercase words', () => {
    expect(src({}).next(500).every((w) => /^[a-z]+$/.test(w))).toBe(true);
  });
  test('numbers', () => {
    expect(src({ numbers: true }).next(500).some((w) => /^\d{1,4}$/.test(w))).toBe(true);
  });
  test('capitals without punctuation', () => {
    expect(src({ capitals: true }).next(500).some((w) => /^[A-Z]/.test(w))).toBe(true);
  });
  test('punctuation ends sentences', () => {
    expect(src({ punctuation: true }).next(500).some((w) => /[.?!]$/.test(w))).toBe(true);
  });
  test('code mode', () => {
    expect(src({ code: true }).next(300).join(' ')).toMatch(/[(){}[\];=]/);
  });
  test('every generated char is routable on the board', () => {
    for (const o of allToggleCombos)
      for (const w of src(o).next(400))
        for (const c of w) expect(resolveChar(board, c), `char ${JSON.stringify(c)}`).not.toBeNull();
  });
  test('same seed, same stream', () => {
    expect(src({}, 7).next(50)).toEqual(src({}, 7).next(50));
  });
});

test('snippets: ascii, <= 60 chars, >= 20 lines per language', () => {
  for (const lang of ['ts', 'py', 'sh'] as const) {
    const lines = CODE_SNIPPETS.filter((s) => s.lang === lang).flatMap((s) => s.lines);
    expect(lines.length).toBeGreaterThanOrEqual(20);
    for (const l of lines) {
      expect(l.length).toBeLessThanOrEqual(60);
      expect(l).toMatch(/^[\x20-\x7e]*$/);
    }
  }
});
