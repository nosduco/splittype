import { expect, test } from 'vitest';
import { generateLessonLine, HOME_ROW_WORDS, type LessonLineInput } from './lessongen';
import { pseudoWord, trainMarkov } from './markov';
import { mulberry32 } from './rng';
import { WORDS } from './words';

const PINKY = new Set(['a', 'q', 'z', 'p', ';', "'", '/']);
const input: LessonLineInput = {
  keys: ['a', 's', 'd', 'f', 'j', 'k', 'l', ';'],
  focus: 'k',
  stage: 'letters',
  missed: [],
  ngrams: [],
  rng: mulberry32(1),
  pinky: PINKY,
};
const fresh = (over: Partial<LessonLineInput> = {}) => generateLessonLine({ ...input, rng: mulberry32(1), ...over });

test('10 distinct words from unlocked keys, focus in at least half', () => {
  const line = fresh();
  expect(line).toHaveLength(10);
  expect(new Set(line).size).toBe(10);
  expect(line.join(' ')).toMatch(/^[asdfjkl; ]+$/);
  expect(line.filter((w) => w.includes('k')).length).toBeGreaterThanOrEqual(5);
});

test('missed words come back only if typeable', () => {
  expect(fresh({ missed: ['flask'] })).toContain('flask');
  expect(fresh({ missed: ['quiz'] })).not.toContain('quiz');
});

test('shift stage capitalizes', () => {
  const all = 'abcdefghijklmnopqrstuvwxyz,.;\'/'.split('');
  expect(fresh({ keys: all, focus: 'e', stage: 'shift' }).some((w) => /[A-Z]/.test(w))).toBe(true);
});

test('deterministic with the same seed', () => {
  expect(fresh()).toEqual(fresh());
});

test('pseudo-words stay inside the allowed letters', () => {
  const m = trainMarkov(WORDS);
  for (let i = 0; i < 20; i++) expect(pseudoWord(m, new Set('asdf'), mulberry32(i))).toMatch(/^[asdf]{3,6}$/);
});

test('a contrast drill puts the confused pair side by side in at least 3 words', () => {
  const line = fresh({ contrast: ['j', 'd'], focus: 'a' });
  expect(line.filter((w) => w.includes('a')).length).toBeGreaterThanOrEqual(5);
  expect(line.filter((w) => w.includes('jd') || w.includes('dj')).length).toBeGreaterThanOrEqual(3);
  expect(line).toHaveLength(10);
  expect(new Set(line).size).toBe(10);
  expect(line.join(' ')).toMatch(/^[asdfjkl; ]+$/);
});

test('the first lessons are real words; only j, which no home row word has, brings made-up ones', () => {
  const real = new Set([...WORDS, ...HOME_ROW_WORDS]);
  for (const focus of ['a', 's', 'd', 'f', 'j', 'k', 'l', ';'])
    for (let seed = 0; seed < 20; seed++) {
      const words = fresh({ focus, rng: mulberry32(seed) }).map((w) => w.replace(/;$/, ''));
      expect(words.filter((w) => !w.includes('j') && !real.has(w)), `${focus} ${seed}`).toEqual([]);
      if (focus !== 'j') expect(words.filter((w) => w.includes('j')), `${focus} ${seed}`).toEqual([]);
    }
});
