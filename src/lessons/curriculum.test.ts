import { describe, expect, test } from 'vitest';
import { buildBoard } from '../board/profile';
import { addAttempt, type KeyStat } from '../stats/keystats';
import { cloneKeymap, fixtureDef, testBoard } from '../test/board';
import {
  advance,
  extraGroups,
  focusKey,
  homeIndexKeys,
  INITIAL_PROGRESS,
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
  expect(progressFromStats(groups, stats, T.wpm, T.acc, new Set(all), { groupIndex: 12, stage: 'ngrams' })).toMatchObject({ groupIndex: 12, stage: 'ngrams' });
});

test('the keys the index fingers rest on', () => {
  expect(homeIndexKeys(board)).toEqual(['f', 'j']);
});

describe('numbers and symbols', () => {
  const groups = unlockGroups(board);
  const letters = groups.flat();
  const extras = extraGroups(board);
  const learned = (keys: string[], latency = 300) => new Map([...keys, 'shift'].map((k) => [k, stat(k, 20, true, latency)]));
  const last = groups.length - 1;

  test('open two at a time: numbers in finger order, then symbols in pairs', () => {
    expect(extras.filter((g) => g.stage === 'numbers').map((g) => g.keys.join(' '))).toEqual(['3 8', '4 7', '2 9', '5 6', '1 0']);
    expect(extras.filter((g) => g.stage === 'symbols').map((g) => g.keys.join(' '))).toEqual([
      '( )', '- _', '! @', '# $', '% &', '= +', '[ ]', '{ }', '* ^', '\\ |', '` ~',
    ]);
  });

  test('leave out what the board cannot type or the computer has elsewhere', () => {
    const keymap = cloneKeymap();
    // no 3 and no - on any layer
    keymap.layers = keymap.layers.map((l) => l.map((r) => r.map((c) => (c === 0x20 || c === 0x2d ? 0 : c))));
    const b = { ...buildBoard(keymap, fixtureDef), off: new Set(['@']) };
    const keys = extraGroups(b).map((g) => g.keys.join(' '));
    expect(keys[0]).toBe('8');
    expect(keys).toContain('!');
    expect(keys).toContain('$');
    expect(keys.join(' ')).not.toMatch(/[-_#@]/);
  });

  test('with the letters on other keys only numbers are taught', () => {
    expect(extraGroups({ ...board, layoutTrusted: false }).every((g) => g.stage === 'numbers')).toBe(true);
  });

  test('come after the capitals, one pair, then the next', () => {
    const next = (p: Parameters<typeof advance>[1], keys: string[]) => advance(groups, p, learned(keys), T.wpm, T.acc, new Set(keys), extras);
    const first = next({ groupIndex: last, stage: 'shift' }, letters);
    expect(first).toEqual({ groupIndex: last, stage: 'numbers', extraOpen: 1 });
    expect(unlockedKeys(groups, first, extras)).toEqual([...letters, '3', '8']);
    expect(next(first, [...letters, '3'])).toBe(first);
    expect(next(first, [...letters, '3', '8'])).toEqual({ groupIndex: last, stage: 'numbers', extraOpen: 2 });
    const numbers = [...letters, ...'3847295610'];
    expect(next({ groupIndex: last, stage: 'numbers', extraOpen: 5 }, numbers)).toEqual({ groupIndex: last, stage: 'symbols', extraOpen: 6 });
    const all = [...letters, ...extras.flatMap((g) => g.keys)];
    expect(next({ groupIndex: last, stage: 'symbols', extraOpen: extras.length }, all)).toEqual({ groupIndex: last, stage: 'ngrams', extraOpen: extras.length });
  });

  test('someone already on letter combinations gets the first pair, not all of them', () => {
    const old = { groupIndex: last, stage: 'ngrams' as const };
    expect(unlockedKeys(groups, old, extras)).toEqual(letters);
    expect(advance(groups, old, learned(letters), T.wpm, T.acc, new Set(letters), extras)).toEqual({ groupIndex: last, stage: 'numbers', extraOpen: 1 });
  });

  test('a pair already learned in the Typing tab is passed over', () => {
    const keys = [...letters, '3', '8', '4', '7'];
    expect(advance(groups, { groupIndex: last, stage: 'shift' }, learned(keys), T.wpm, T.acc, new Set(keys), extras)).toEqual({
      groupIndex: last,
      stage: 'numbers',
      extraOpen: 3,
    });
  });

  test('a board with none of them goes from capitals to letter combinations', () => {
    expect(advance(groups, { groupIndex: last, stage: 'shift' }, learned(letters), T.wpm, T.acc, new Set(letters), []).stage).toBe('ngrams');
  });

  test('need accuracy, not speed', () => {
    const slow = new Map([...learned(letters), ...['3', '8'].map((k) => [k, stat(k, 20, true, 1400)] as const)]);
    expect(advance(groups, { groupIndex: last, stage: 'numbers', extraOpen: 1 }, slow, T.wpm, T.acc, new Set(letters), extras).extraOpen).toBe(2);
    const wrong = new Map([...slow, ['3', stat('3', 20, false)]]);
    expect(advance(groups, { groupIndex: last, stage: 'numbers', extraOpen: 1 }, wrong, T.wpm, T.acc, new Set(letters), extras).extraOpen).toBe(1);
  });

  test('on another board they start again at the first pair not learned yet', () => {
    const ever = new Set([...letters, '3', '8']);
    const prev = { groupIndex: 2, stage: 'symbols' as const, extraOpen: 9 };
    expect(progressFromStats(groups, new Map(), T.wpm, T.acc, ever, prev, extras)).toEqual({ groupIndex: last, stage: 'numbers', extraOpen: 2 });
    const all = new Set([...letters, ...extras.flatMap((g) => g.keys)]);
    expect(progressFromStats(groups, new Map(), T.wpm, T.acc, all, prev, extras)).toEqual({ groupIndex: last, stage: 'ngrams', extraOpen: extras.length });
  });

  describe('focus', () => {
    const now = 1000;
    const all = [...letters, '3', '8'];
    const at = (k: string, latency: number): [string, KeyStat] => [k, { char: k, samples: Array.from({ length: 30 }, () => ({ t: now, correct: true, latencyMs: latency })) }];
    test('a learned number is slow by nature, so the weakest key is a letter', () => {
      const stats = new Map([...letters.map((k) => at(k, k === 'e' ? 330 : 200)), at('3', 1400), at('8', 1400)]);
      expect(focusKey(all, stats, T.wpm, T.acc, board, new Set(all), now)).toBe('e');
    });
    test('numbers left alone for a week take every other line at most', () => {
      const stats = new Map(letters.map((k) => at(k, 200)));
      const old = stat('3', 20);
      stats.set('3', { ...old, samples: old.samples.map((s) => ({ ...s, t: now - 8 * 86400000 })) });
      stats.set('8', at('8', 200)[1]);
      expect(focusKey(all, stats, T.wpm, T.acc, board, new Set(all), now, true)).toBe('3');
      expect(focusKey(all, stats, T.wpm, T.acc, board, new Set(all), now, false)).not.toBe('3');
    });
  });
});
