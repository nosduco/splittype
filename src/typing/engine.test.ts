import { describe, expect, test } from 'vitest';
import { buildBoard } from '../board/profile';
import { cloneKeymap, fixtureDef, testBoard } from '../test/board';
import { BS, ch } from '../test/strokes';
import { attemptsFromResults } from '../stats/keystats';
import { createEngine, type Engine } from './engine';

const board = testBoard();
const opts = { strictShift: false, idleMs: 5000 };
const type = (e: Engine, text: string) => [...text].map((c) => e.apply(ch(c)));

describe('free mode', () => {
  test('commits correct and transposed words', () => {
    const e = createEngine(board, 'free', ['the', 'cat'], opts);
    type(e, 'the ');
    expect(e.view().committed[0]).toMatchObject({ correctChars: 3, uncorrected: 0 });
    type(e, 'cta ');
    expect(e.view().committed[1].uncorrected).toBe(2);
    expect(e.view().committed[1].results.map((r) => r.label).slice(1, 3)).toEqual(['transposition', 'transposition']);
  });

  test('backspace fixes but the error still counts', () => {
    const e2 = createEngine(board, 'free', ['the'], opts);
    type(e2, 'tx');
    e2.apply(BS());
    type(e2, 'he ');
    expect(e2.view().committed[0].uncorrected).toBe(0);
    expect(e2.view().committed[0].results.filter((r) => !r.correct)).toHaveLength(1);
  });

  test('space on empty buffer is ignored', () => {
    const e3 = createEngine(board, 'free', ['the'], opts);
    expect(e3.apply(ch(' '))).toBeNull();
  });

  test('cannot backspace into a committed word', () => {
    const e4 = createEngine(board, 'free', ['the', 'cat'], opts);
    type(e4, 'the ');
    e4.apply(BS());
    expect(e4.view().wordIndex).toBe(1);
  });

  test('latency excludes idle gaps', () => {
    const e5 = createEngine(board, 'free', ['the'], opts);
    const r = [e5.apply(ch('t', 'none', 0)), e5.apply(ch('h', 'none', 300)), e5.apply(ch('e', 'none', 6000))];
    expect(r.map((x) => x?.latencyMs)).toEqual([null, 300, null]);
  });
});

describe('stop mode', () => {
  test('wrong key does not advance', () => {
    const st = createEngine(board, 'stop', ['as'], opts);
    expect(st.apply(ch('d'))).toMatchObject({ correct: false, label: 'wrong-finger' });
    expect(st.nextChar()).toBe('a');
    expect(st.apply(ch('a'))?.correct).toBe(true);
    expect(st.nextChar()).toBe('s');
  });

  test('same-hand Shift flagged; strictShift blocks', () => {
    const loose = createEngine(board, 'stop', ['A'], opts);
    expect(loose.apply(ch('A', 'L'))).toMatchObject({ correct: true, sameHandShift: true, shifted: true });
    const strict = createEngine(board, 'stop', ['A'], { ...opts, strictShift: true });
    expect(strict.apply(ch('A', 'L'))).toMatchObject({ correct: false, sameHandShift: true });
    expect(strict.nextChar()).toBe('A');
    expect(strict.apply(ch('A', 'R'))?.correct).toBe(true);
  });
});

// Recovery practice: a mistake sends the cursor back to the start of the word.
describe('stop mode: restart the word after a mistake', () => {
  const restart = { strictShift: false, idleMs: 5000, restartWordOnError: true };
  test('a wrong key mid-word moves the cursor back to the first letter', () => {
    const e = createEngine(board, 'stop', ['sad', 'lad'], restart);
    e.apply(ch('s'));
    e.apply(ch('a'));
    const r = e.apply(ch('f'))!;
    expect(r.correct).toBe(false);
    expect(e.nextChar()).toBe('s');
    expect(e.view().buffer).toBe('');
    for (const c of 'sad ') e.apply(ch(c));
    expect(e.view().committed[0].target).toBe('sad');
    expect(e.nextChar()).toBe('l');
  });
  test('off by default: the cursor stays on the missed letter', () => {
    const e = createEngine(board, 'stop', ['sad'], opts);
    e.apply(ch('s'));
    e.apply(ch('f'));
    expect(e.nextChar()).toBe('a');
  });
  test('a missed space restarts the word too', () => {
    const e = createEngine(board, 'stop', ['sad', 'lad'], restart);
    for (const c of 'sad') e.apply(ch(c));
    e.apply(ch('l'));
    expect(e.nextChar()).toBe('s');
  });
  test('keys already on their way after a mistake are not scored', () => {
    const e = createEngine(board, 'stop', ['flask', 'dad'], restart);
    type(e, 'fl');
    const slip = e.apply(ch('d'))!;
    // the rest of the word was already on its way
    expect(type(e, 'sk')).toEqual([null, null]);
    expect(e.view().lastResult).toBe(slip);
    type(e, 'flask dad');
    const results = e.view().committed.flatMap((w) => w.results);
    expect(results.filter((r) => !r.correct)).toEqual([slip]);
    expect(attemptsFromResults(results, 'stop').filter((a) => !a.sample.correct).map((a) => a.key)).toEqual(['a']);
  });
  test('the time it takes to notice a mistake is not the speed of the first letter', () => {
    const e = createEngine(board, 'stop', ['sad'], restart);
    e.apply(ch('s', 'none', 0));
    e.apply(ch('f', 'none', 200));
    expect(e.apply(ch('s', 'none', 1400))!.latencyMs).toBeNull();
    expect(e.apply(ch('a', 'none', 1600))!.latencyMs).toBe(200);
  });
});

describe('stop mode: one mistake counts once', () => {
  test('more wrong keys before the missed letter are not scored, with the restart off too', () => {
    const e = createEngine(board, 'stop', ['sad'], opts);
    e.apply(ch('s'));
    expect(e.apply(ch('f'))!.correct).toBe(false);
    expect(e.apply(ch('d'))).toBeNull();
    expect(e.apply(ch('a'))!.correct).toBe(true);
    expect(e.apply(ch('f'))!.correct).toBe(false);
  });
});

describe('stop mode: Space with nothing typed is ignored, as in free mode', () => {
  test('at the start of a line', () => {
    const e = createEngine(board, 'stop', ['fall', 'dad'], opts);
    expect(e.apply(ch(' '))).toBeNull();
    expect(e.apply(ch('f'))!.correct).toBe(true);
  });
  test('a second Space between words', () => {
    const e = createEngine(board, 'stop', ['fall', 'dad'], opts);
    type(e, 'fall ');
    expect(e.apply(ch(' '))).toBeNull();
    expect(e.nextChar()).toBe('d');
  });
  test('Space in the middle of a word is still a mistake', () => {
    const e = createEngine(board, 'stop', ['fall', 'dad'], opts);
    type(e, 'fa');
    expect(e.apply(ch(' '))!.correct).toBe(false);
  });
});

describe('labels only where the board model backs them', () => {
  test('no same-hand Shift label when Shift checks are off', () => {
    const on = createEngine(board, 'stop', ['A'], opts).apply(ch('A', 'L'))!;
    expect(on.sameHandShift).toBe(true);
    const d = cloneKeymap();
    d.layers[0][8][0] = 0xe1;
    const off = createEngine(buildBoard(d, fixtureDef), 'stop', ['A'], opts).apply(ch('A', 'L'))!;
    expect(off.correct).toBe(true);
    expect(off.sameHandShift).toBe(false);
  });

  test('an ambiguous wrong key is an error with no technique label', () => {
    const d = cloneKeymap();
    d.layers[1][7][2] = 0x1b;
    const r = createEngine(buildBoard(d, fixtureDef), 'stop', ['d'], opts).apply(ch('x'))!;
    expect(r.correct).toBe(false);
    expect(r.label).toBe('wrong-key');
  });

  test('an untrusted OS layout gives no technique flags', () => {
    expect(createEngine(board, 'stop', ['ad'], opts).apply(ch('f'))!.label).toBe('wrong-finger');
    const untrusted = { ...board, layoutTrusted: false };
    const r = createEngine(untrusted, 'stop', ['ad'], opts).apply(ch('f'))!;
    expect(r.correct).toBe(false);
    expect(r.label).toBe('wrong-key');
    expect(r.drift).toBe(false);
    const free = createEngine(untrusted, 'free', ['ad', 'x'], opts);
    type(free, 'fd ');
    expect(free.view().committed[0].results[0].label).toBe('wrong-key');
  });

  test('a wrong key with no technique label still counts as a miss in Endless key stats', () => {
    const untrusted = { ...board, layoutTrusted: false };
    const free = createEngine(untrusted, 'free', ['ad', 'x'], opts);
    type(free, 'fd ');
    const attempts = attemptsFromResults(free.view().committed[0].results, 'free');
    expect(attempts.filter((a) => a.key === 'a').map((a) => a.sample.correct)).toEqual([false]);
    expect(attempts.filter((a) => a.key === 'd').map((a) => a.sample.correct)).toEqual([true]);
  });
});

describe('a letter typed twice in lessons', () => {
  const stop = (words: string[]) => createEngine(testBoard(), 'stop', words, { strictShift: false, idleMs: 5000 });
  const last = (e: ReturnType<typeof stop>, typed: string) => [...typed].map((c) => e.apply(ch(c))).at(-1)!;

  test('is extra, not the wrong hand', () => {
    expect(last(stop(['then', 'x']), 'tt')).toMatchObject({ correct: false, label: 'extra', crossedGap: false });
    expect(last(stop(['will', 'x']), 'willl')).toMatchObject({ correct: false, label: 'extra' });
  });
  test('does not count against the letter that was next', () => {
    const e = stop(['then', 'x']);
    const results = [...'tt'].map((c) => e.apply(ch(c))!);
    expect(attemptsFromResults(results, 'stop').map((a) => [a.key, a.sample.correct])).toEqual([['t', true]]);
  });
});

test('Space against a letter is a wrong key, never a wrong hand or finger', () => {
  const e = createEngine(testBoard(), 'stop', ['long', 'x'], { strictShift: false, idleMs: 5000 });
  e.apply(ch('l'));
  expect(e.apply(ch(' '))).toMatchObject({ correct: false, label: 'wrong-key', crossedGap: false });
  const early = createEngine(testBoard(), 'stop', ['so', 'x'], { strictShift: false, idleMs: 5000 });
  early.apply(ch('s'));
  early.apply(ch('o'));
  expect(early.apply(ch('k'))).toMatchObject({ correct: false, label: 'wrong-key' });
});

test.each(['free', 'stop'] as const)('Backspace leaves the note about the last mistake up (%s)', (mode) => {
  const e = createEngine(testBoard(), mode, ['then', 'x'], { strictShift: false, idleMs: 5000 });
  e.apply(ch('r'));
  const note = e.view().lastResult;
  expect(note?.label).toBeTruthy();
  e.apply(BS());
  expect(e.view().lastResult).toBe(note);
  expect(e.view().buffer).toBe('');
});
