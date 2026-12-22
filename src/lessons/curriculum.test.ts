import { describe, expect, test } from 'vitest';
import { buildBoard } from '../board/profile';
import { addAttempt, type KeyStat } from '../stats/keystats';
import { cloneKeymap, fixtureDef, testBoard } from '../test/board';
import {
  advance,
  focusKey,
  homeIndexKeys,
  INITIAL_PROGRESS,
  lessonGroups,
  lessonKeys,
  progressFromStats,
  slippedKeys,
  spaceStatus,
  unlockGroups,
  unlockedKeys,
} from './curriculum';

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

test('characters off the base layer are left out of lessons', () => {
  const data = cloneKeymap();
  data.layers[0][7][1] = 0x00; // the ; key types nothing
  const b = buildBoard(data, fixtureDef);
  expect(lessonKeys(b)).not.toContain(';');
  expect(unlockGroups(b).flat()).not.toContain(';');
  expect(lessonKeys(board)).toContain(';');
});

test('progress resumes after the last fully graduated group', () => {
  const groups = unlockGroups(board);
  const stats = graduatedAll([...groups[0], ...groups[1]]);
  expect(progressFromStats(groups, stats, T.wpm, T.acc, new Set(), INITIAL_PROGRESS)).toEqual({ groupIndex: 2, stage: 'letters' });
  expect(progressFromStats(groups, new Map(), T.wpm, T.acc, new Set(), { groupIndex: 5, stage: 'letters' })).toEqual(INITIAL_PROGRESS);
  const all = graduatedAll(groups.flat());
  expect(progressFromStats(groups, all, T.wpm, T.acc, new Set(), { groupIndex: 0, stage: 'shift' })).toEqual({
    groupIndex: groups.length - 1,
    stage: 'shift',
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
    expect(focusKey(keys, stats, T.wpm, T.acc, board)).toBe('d');
  });
});

// From Tony's first session: k (never graduated, 87%) got the focus in 3 of 100 lines.
describe('focus goes to the key furthest from graduating, accuracy first', () => {
  const keys = ['a', 's', 'd', 'f', 'j', 'k', 'l', ';'];
  const acc = (char: string, wrong: number, latency = 200) => {
    let s: KeyStat = { char, samples: [] };
    for (let i = 0; i < 30; i++) s = addAttempt(s, { t: i, correct: i >= wrong, latencyMs: i >= wrong ? latency : null });
    return s;
  };
  test('a never-graduated inaccurate key beats a slipped key', () => {
    const stats = new Map(keys.map((k) => [k, acc(k, 0)]));
    stats.set('k', acc('k', 4));
    stats.set('d', acc('d', 2));
    expect(focusKey(keys, stats, T.wpm, T.acc, board)).toBe('k');
  });
  test('accuracy outranks speed', () => {
    const stats = new Map(keys.map((k) => [k, acc(k, 0)]));
    stats.set('k', acc('k', 3, 150));
    stats.set('a', acc('a', 0, 600));
    expect(focusKey(keys, stats, T.wpm, T.acc, board)).toBe('k');
  });
  test('a key that graduated before holds the group open unless it falls under the keep line', () => {
    const groups = unlockGroups(board);
    const stats = new Map(keys.map((k) => [k, acc(k, 0)]));
    stats.set('k', acc('k', 3));
    expect(advance(groups, INITIAL_PROGRESS, stats, T.wpm, T.acc, new Set(keys))).toEqual({ groupIndex: 1, stage: 'letters' });
    expect(advance(groups, INITIAL_PROGRESS, stats, T.wpm, T.acc, new Set())).toEqual(INITIAL_PROGRESS);
    expect(slippedKeys(keys, stats, T.wpm, T.acc, new Set(keys))).toEqual([]);
  });
});

test('Space counts as learned once every key of the first lesson has been learned', () => {
  const home = unlockGroups(board)[0];
  expect(spaceStatus(board, new Set())).toBe('learning');
  expect(spaceStatus(board, new Set(home.slice(1)))).toBe('learning');
  expect(spaceStatus(board, new Set(home))).toBe('graduated');
});

describe('what the next line works on', () => {
  const DAY = 86400000;
  const now = 100 * DAY;
  const keys = ['a', 's', 'd'];
  /** 30 presses that ended this many days ago. */
  const pressed = (char: string, daysAgo: number, wrong = 0, latency = 200): KeyStat => ({
    char,
    samples: Array.from({ length: 30 }, (_, i) => ({ t: now - daysAgo * DAY - i * 1000, correct: i >= wrong, latencyMs: i >= wrong ? latency : null })),
  });
  const focus = (stats: KeyStat[], ever: string[]) => focusKey(keys, new Map(stats.map((x) => [x.char, x])), T.wpm, T.acc, board, new Set(ever), now);

  test('a key still to be learned comes before a learned one with a few slips', () => {
    // 28 of 30 keeps a learned key learned; d has never been fast enough
    expect(focus([pressed('a', 0, 2), pressed('s', 0), pressed('d', 0, 0, 480)], ['a', 's'])).toBe('d');
  });
  test('a learned key left alone for a week is checked first', () => {
    expect(focus([pressed('a', 0), pressed('s', 8), pressed('d', 0, 0, 480)], ['a', 's'])).toBe('s');
    expect(focus([pressed('a', 0), pressed('s', 6), pressed('d', 0, 0, 480)], ['a', 's'])).toBe('d');
  });
  test('the check takes turns with the keys that wait, so short weekly visits still open new ones', () => {
    const stats = new Map([pressed('a', 0), pressed('s', 8), pressed('d', 0, 0, 480)].map((x) => [x.char, x]));
    const on = (recheck: boolean, ever: string[]) => focusKey(keys, stats, T.wpm, T.acc, board, new Set(ever), now, recheck);
    expect(on(true, ['a', 's'])).toBe('s');
    expect(on(false, ['a', 's'])).toBe('d');
    // nothing waits: check it
    stats.set('d', pressed('d', 0));
    expect(on(false, keys)).toBe('s');
  });
  test('with every key learned, the weakest', () => {
    expect(focus([pressed('a', 0, 2), pressed('s', 0), pressed('d', 0)], keys)).toBe('a');
  });
});

test('one learned key below its line does not lock the others on a new board', () => {
  const groups = unlockGroups(board);
  const all = groups.flat();
  const stats = graduatedAll(all);
  let a = stats.get('a')!;
  for (let i = 0; i < 5; i++) a = addAttempt(a, { t: 100 + i, correct: false, latencyMs: null });
  stats.set('a', a);
  expect(progressFromStats(groups, stats, T.wpm, T.acc, new Set(all), { groupIndex: 12, stage: 'ngrams' })).toEqual({ groupIndex: 12, stage: 'ngrams' });
});

test('the keys the index fingers rest on', () => {
  expect(homeIndexKeys(board)).toEqual(['f', 'j']);
});

test('a touch typist gets the home row, then every other key at once', () => {
  const groups = unlockGroups(board);
  expect(lessonGroups(board, false)).toEqual(groups);
  expect(lessonGroups(board, true)).toEqual([groups[0], groups.slice(1).flat()]);
});
