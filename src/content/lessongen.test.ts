import { expect, test } from 'vitest';
import { CONTRACTIONS, generateLessonLine, HOME_ROW_WORDS, type LessonLineInput } from './lessongen';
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

const ALL = "abcdefghijklmnopqrstuvwxyz,.;'/".split('');
/** The words of many lines, with every letter unlocked and each letter in turn as the focus. */
const lines = () => ALL.flatMap((focus) => Array.from({ length: 10 }, (_, seed) => fresh({ keys: ALL, focus, rng: mulberry32(seed) })));

test('words come from the most common ones that fit', () => {
  const rank = new Map(WORDS.map((w, i) => [w, i]));
  const text = Array.from({ length: 100 }, (_, seed) => fresh({ keys: ALL, focus: 'e', rng: mulberry32(seed) }));
  const words = text.flat().flatMap((t) => t.replace(/'s$/, '').split(/[^a-z]+/).filter(Boolean));
  const common = words.filter((w) => (rank.get(w) ?? Infinity) < 1000);
  expect(common.length / words.length).toBeGreaterThan(0.95);
  // and there are enough of them that lines do not repeat themselves
  expect(new Set(words).size).toBeGreaterThan(200);
});

test('only short words are joined with a slash', () => {
  const joined = lines().flat().filter((t) => t.includes('/') && t !== '/');
  expect(joined.length).toBeGreaterThan(50);
  expect(joined.filter((t) => t.split('/').some((w) => w.length > 5))).toEqual([]);
  expect(joined.filter((t) => new Set(t.split('/')).size === 1)).toEqual([]);
});

test('a line about the slash still has about 4 of them', () => {
  const slashes = Array.from({ length: 50 }, (_, seed) => fresh({ keys: ALL, focus: '/', rng: mulberry32(seed) }).join('').split('/').length - 1);
  expect(slashes.reduce((a, b) => a + b, 0) / slashes.length).toBeGreaterThan(3.8);
});

test('the apostrophe comes in real contractions', () => {
  const real = new Set(CONTRACTIONS);
  expect(lines().flat().filter((t) => t.includes("'") && !real.has(t))).toEqual([]);
  const about = Array.from({ length: 50 }, (_, seed) => fresh({ keys: ALL, focus: "'", rng: mulberry32(seed) }).filter((w) => w.includes("'")).length);
  expect(about.reduce((a, b) => a + b, 0) / about.length).toBeGreaterThan(3.8);
});

test('a contraction does not take the place of a drill word', () => {
  for (let seed = 0; seed < 100; seed++) {
    const n = fresh({ keys: ALL, focus: "'", contrast: ['d', 's'], rng: mulberry32(seed) }).filter((w) => /ds|sd/.test(w)).length;
    expect(n, `seed ${seed}`).toBeGreaterThanOrEqual(3);
  }
});

test('a contraction does not take the place of a focus word', () => {
  for (let seed = 0; seed < 100; seed++) {
    const n = fresh({ keys: ALL, focus: 'q', rng: mulberry32(seed) }).filter((w) => w.includes('q')).length;
    expect(n, `seed ${seed}`).toBeGreaterThanOrEqual(5);
  }
});

test('a quote on the home row gets practice before any contraction can be typed', () => {
  const keys = [...'asdfjkl', "'"];
  for (let seed = 0; seed < 50; seed++) {
    const words = fresh({ keys, focus: "'", rng: mulberry32(seed) });
    expect(words.join(''), `seed ${seed}`).toMatch(/^[asdfjkl']+$/);
  }
  const about = Array.from({ length: 50 }, (_, seed) => fresh({ keys, focus: "'", rng: mulberry32(seed) }).filter((w) => /^'[a-z]+'$/.test(w)).length);
  expect(about.reduce((a, b) => a + b, 0) / about.length).toBeGreaterThan(3.8);
});

const LETTERS = "abcdefghijklmnopqrstuvwxyz,.;'/".split('');
const SYMBOLS = [...'()-_!@#$%&=+[]{}*^\\|`~'];
/** Lines from 40 seeds. */
const forty = (over: Partial<LessonLineInput>) => Array.from({ length: 40 }, (_, i) => fresh({ rng: mulberry32(i), ...over }));
const isWord = (w: string) => /^[a-z,.;'/]+$/.test(w);

test('a number line is mostly words, with the new number in 4 places', () => {
  for (const line of forty({ keys: [...LETTERS, '3', '8'], focus: '3', stage: 'numbers' })) {
    expect(line).toHaveLength(10);
    expect(new Set(line).size).toBe(10);
    const numbers = line.filter((w) => /\d/.test(w));
    expect(numbers.every((w) => /^[38]{1,4}$/.test(w))).toBe(true);
    expect(numbers.filter((w) => w.includes('3')).length).toBeGreaterThanOrEqual(4);
    expect(line.filter(isWord).length).toBeGreaterThanOrEqual(5);
    // never two in a row, and a word comes first
    expect(isWord(line[0])).toBe(true);
    expect(line.some((w, i) => i > 0 && /\d/.test(w) && /\d/.test(line[i - 1]))).toBe(false);
  }
});

test('a number never starts with 0 unless it is 0', () => {
  for (const line of forty({ keys: [...LETTERS, ...'3847295610'], focus: '0', stage: 'numbers' })) {
    const numbers = line.filter((w) => /\d/.test(w));
    expect(numbers.filter((w) => w.includes('0')).length).toBeGreaterThanOrEqual(4);
    for (const w of numbers) expect(w).toMatch(/^(0|[1-9]\d*)$/);
  }
});

test('every symbol comes on short words, using only what is open', () => {
  SYMBOLS.forEach((focus, i) => {
    // pairs open together
    const open = SYMBOLS.slice(0, i + 2 - (i % 2));
    const allowed = new Set([...LETTERS, ...'0123456789', ...open]);
    for (const line of forty({ keys: [...allowed], focus, stage: 'symbols' })) {
      expect(line).toHaveLength(10);
      expect(new Set(line).size).toBe(10);
      expect([...line.join('')].filter((c) => !allowed.has(c))).toEqual([]);
      expect(line.filter((w) => w.includes(focus)).length).toBeGreaterThanOrEqual(4);
      expect(line.filter(isWord).length).toBeGreaterThanOrEqual(5);
      for (const w of line) if (w.includes(focus)) expect(w.length).toBeLessThanOrEqual(13);
    }
  });
});

test('a symbol whose partner is not on the board still gets its lines', () => {
  for (const line of forty({ keys: [...LETTERS, '['], focus: '[', stage: 'symbols' })) {
    expect(line.filter((w) => w.includes('[')).length).toBeGreaterThanOrEqual(4);
    expect(line.join('')).not.toMatch(/[\]\d]/);
  }
});

test('letter combinations keep one number or symbol per line', () => {
  for (const line of forty({ keys: [...LETTERS, ...'3847', ...SYMBOLS], focus: 'e', stage: 'ngrams', ngrams: ['th', 'er'] })) {
    expect(line.filter((w) => !isWord(w))).toHaveLength(1);
    expect(line.filter((w) => /th|er/.test(w)).length).toBeGreaterThanOrEqual(5);
  }
});

test('a line for a letter that slipped has no numbers or symbols', () => {
  for (const line of forty({ keys: [...LETTERS, '3', '8', '(', ')'], focus: 'e', stage: 'letters' })) expect(line.every(isWord)).toBe(true);
});
