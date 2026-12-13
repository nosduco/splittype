import { describe, expect, test } from 'vitest';
import { buildBoard } from '../board/keymap';
import { addAttempt, type KeyStat } from '../stats/keystats';
import { cloneKeymap, fixtureDef, testBoard } from '../test/board';
import { advance, focusKey, INITIAL_PROGRESS, slippedKeys, unlockGroups, unlockedKeys } from './curriculum';

const board = testBoard();
const T = { wpm: 35, acc: 0.95 };

function stat(char: string, n: number, correct = true, latency = 300): KeyStat {
  let s: KeyStat = { char, samples: [] };
  for (let i = 0; i < n; i++) s = addAttempt(s, { t: i, correct, latencyMs: correct ? latency : null });
  return s;
}
const graduatedAll = (keys: string[]) => new Map(keys.map((k) => [k, stat(k, 20)]));

describe('unlockGroups', () => {
  test('follows physical positions', () => {
    expect(unlockGroups(board)).toEqual([
      ['a', 's', 'd', 'f', 'j', 'k', 'l', ';'],
      ['g', 'h'],
      ['e', 'i'],
      ['r', 'u'],
      ['w', 'o'],
      ['t', 'y'],
      ['q', 'p'],
      ['c', ','],
      ['v', 'm'],
      ['x', '.'],
      ['b', 'n'],
      ['z', "'"],
      ['/'],
    ]);
  });
  test('order follows positions after a remap', () => {
    const data = cloneKeymap();
    data.layers[0][2][1] = 0x14; // q on the A position
    data.layers[0][1][1] = 0x04; // a on the Q position
    const groups = unlockGroups(buildBoard(data, fixtureDef));
    expect(groups[0][0]).toBe('q');
    expect(groups[6]).toEqual(['a', 'p']);
  });
});

describe('advance', () => {
  const groups = unlockGroups(board);
  test('only when every unlocked key is graduated', () => {
    const keys = unlockedKeys(groups, INITIAL_PROGRESS);
    const almost = graduatedAll(keys.slice(1));
    expect(advance(groups, INITIAL_PROGRESS, almost, T.wpm, T.acc)).toEqual(INITIAL_PROGRESS);
    expect(advance(groups, INITIAL_PROGRESS, graduatedAll(keys), T.wpm, T.acc)).toEqual({ groupIndex: 1, stage: 'letters' });
    const last = { groupIndex: groups.length - 1, stage: 'letters' as const };
    expect(advance(groups, last, graduatedAll(groups.flat()), T.wpm, T.acc).stage).toBe('shift');
  });
  test('shift stage completes when the shift pseudo-key graduates on accuracy', () => {
    const p = { groupIndex: groups.length - 1, stage: 'shift' as const };
    const stats = graduatedAll(groups.flat());
    stats.set('shift', stat('shift', 20, true, 2000));
    expect(advance(groups, p, stats, T.wpm, T.acc).stage).toBe('ngrams');
  });
  test('a slipped letter holds any stage in place', () => {
    const p = { groupIndex: groups.length - 1, stage: 'shift' as const };
    const stats = graduatedAll(groups.flat());
    stats.set('shift', stat('shift', 20));
    stats.set('a', stat('a', 30, false));
    expect(advance(groups, p, stats, T.wpm, T.acc)).toEqual(p);
  });
});

describe('focus', () => {
  const keys = ['a', 's', 'd', 'f'];
  test('under-sampled keys first, pinkies favoured', () => {
    const stats = new Map([
      ['s', stat('s', 10)],
      ['a', stat('a', 10)],
      ['d', stat('d', 20)],
      ['f', stat('f', 20)],
    ]);
    expect(focusKey(keys, stats, T.wpm, T.acc, board)).toBe('a');
  });
  test('then the lowest score', () => {
    const stats = new Map([
      ['a', stat('a', 20, true, 200)],
      ['s', stat('s', 20, true, 600)],
      ['d', stat('d', 20)],
      ['f', stat('f', 20)],
    ]);
    expect(focusKey(keys, stats, T.wpm, T.acc, board)).toBe('s');
  });
  test('a slipped key always wins', () => {
    const stats = graduatedAll(keys);
    stats.set('d', stat('d', 30, false));
    const slipped = slippedKeys(keys, stats, T.wpm, T.acc, new Set(keys));
    expect(slipped).toEqual(['d']);
    expect(focusKey(keys, stats, T.wpm, T.acc, board, slipped)).toBe('d');
  });
});
