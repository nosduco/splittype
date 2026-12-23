import type { LessonProgress } from '../lessons/curriculum';
import { needsSpeed } from '../stats/keystats';
import { pseudoWord, trainMarkov, type Markov } from './markov';
import { pick, type Rng } from './rng';
import { WORDS } from './words';

export interface LessonLineInput {
  keys: string[];
  focus: string;
  stage: LessonProgress['stage'];
  missed: string[];
  ngrams: string[];
  rng: Rng;
  /** Lesson keys typed by a pinky on the current keymap. */
  pinky: Set<string>;
  /** Two keys that keep standing in for each other: words alternate them side by side. */
  contrast?: [string, string] | null;
  words?: string[];
}

/**
 * Real words on the eight home keys that are too rare for the frequency list. With them the first
 * lessons are English too, instead of made-up words. No English word uses only the home row and j.
 */
export const HOME_ROW_WORDS = ['alas', 'dads', 'fad', 'fads', 'flak', 'flask', 'flasks', 'lad', 'lads', 'lass', 'salads', 'salsa', 'salsas', 'sass'];
/** The word list has no apostrophes, and 's on any common word reads badly (and's, up's). */
export const CONTRACTIONS =
  "it's that's what's let's he's she's there's here's who's where's don't can't won't isn't aren't wasn't didn't doesn't couldn't wouldn't hasn't haven't you're we're they're you'll we'll they'll you've we've they've".split(' ');
const LESSON_WORDS = [...WORDS, ...HOME_ROW_WORDS];

const LINE_WORDS = 10;
const MIN_FOCUS_WORDS = 5;
/** Places in a line that carry the number or symbol it is about. */
const FOCUS_EXTRAS = 4;
/** How a symbol turns up in text. W and V stand for short words, N for a number. */
const SYMBOL_FORMS: Record<string, string[]> = {
  '(': ['(W)', 'W()'],
  ')': ['(W)', 'W()'],
  '-': ['W-V'],
  _: ['W_V', '_W'],
  '!': ['W!', '!W'],
  '@': ['@W', 'W@V'],
  '#': ['#W', '#N'],
  $: ['$N', '$W'],
  '%': ['N%', '%W'],
  '&': ['W&V', '&W'],
  '=': ['W=V', 'W=N'],
  '+': ['W+V', 'N+N'],
  '[': ['[W]', 'W[N]'],
  ']': ['[W]', 'W[N]'],
  '{': ['{W}'],
  '}': ['{W}'],
  '*': ['*W', 'W*V'],
  '^': ['^W', 'W^N'],
  '\\': ['\\W', 'W\\V'],
  '|': ['W|V'],
  '`': ['`W`'],
  '~': ['~W', '~/W'],
};
const MIN_NGRAM_WORDS = 5;
const CONTRAST_WORDS = 3;
const MIN_REAL_WORDS = 20;
const MAX_MISSED = 3;
/** Lines draw on this many words, the most common ones that fit the keys (and the focus key). */
const COMMON_WORDS = 200;
/** The longest word that joins another with a slash, so a slip near the end does not mean retyping a mouthful. */
const MAX_JOINED = 5;
const P_PUNCT = 0.12;
const P_PUNCT_FOCUS = 0.5;
const P_CAPITAL = 0.5;
const P_SHIFTED_PUNCT = 0.15;
const SHIFTED: Record<string, string> = { ',': '<', '.': '>', ';': ':', "'": '"', '/': '?' };

let markov: Markov | null = null;
const model = () => (markov ??= trainMarkov(WORDS));

function shuffle<T>(rng: Rng, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function weightedPick(rng: Rng, xs: string[], pinky: Set<string>): string {
  const weights = xs.map((w) => 1 + [...w].filter((c) => pinky.has(c)).length);
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < xs.length; i++) {
    r -= weights[i];
    if (r <= 0) return xs[i];
  }
  return xs[xs.length - 1];
}

export function generateLessonLine(input: LessonLineInput): string[] {
  const { rng, keys, focus, stage, pinky } = input;
  const keySet = new Set(keys);
  const letters = new Set(keys.filter((k) => /^[a-z]$/.test(k)));
  const dictionary = (input.words ?? LESSON_WORDS).filter((w) => w.length >= 2 && [...w].every((c) => letters.has(c)));
  const useReal = dictionary.length >= MIN_REAL_WORDS;
  const chosen = new Set<string>();

  const typeable = (w: string) => [...w.toLowerCase()].every((c) => keySet.has(c) || keySet.has(reverseShift(c)));
  const missed = input.missed.filter(typeable).slice(0, MAX_MISSED);

  const insert = (w: string, part: string) => {
    const at = Math.floor(rng() * (w.length + 1));
    return w.slice(0, at) + part + w.slice(at);
  };

  const candidate = (mustContain: string | null): string => {
    for (let tries = 0; tries < 60; tries++) {
      let w: string | null = null;
      if (useReal) {
        // the word list is in frequency order
        const pool = dictionary.filter((d) => (mustContain ? d.includes(mustContain) : focus !== '/' || d.length <= MAX_JOINED));
        if (pool.length) w = weightedPick(rng, pool.slice(0, COMMON_WORDS), pinky);
      }
      if (w === null) {
        w = pseudoWord(model(), letters, rng);
        if (mustContain && !w.includes(mustContain)) {
          // give the model a chance to produce it naturally before forcing it in
          if (!useReal && tries < 40) continue;
          w = insert(w, mustContain);
        }
      }
      if (!chosen.has(w) && !missed.includes(w)) return w;
    }
    // Last resort: a fresh pseudo-word that is not a repeat.
    let w = pseudoWord(model(), letters, rng);
    if (mustContain) w = insert(w, mustContain);
    while (chosen.has(w)) w += pick(rng, [...letters]);
    return w;
  };

  const body: string[] = [];
  const add = (w: string) => {
    chosen.add(w);
    body.push(w);
  };

  const extras = keys.filter((k) => !needsSpeed(k));
  const digits = extras.filter((k) => /^\d$/.test(k));
  const short = dictionary.filter((w) => w.length <= MAX_JOINED).slice(0, COMMON_WORDS);
  const shortWord = () => (short.length ? pick(rng, short) : pseudoWord(model(), letters, rng).slice(0, MAX_JOINED));

  /** A number of one to `most` digits with `d` in it, the others from the open ones. */
  const numberWith = (d: string, most: number): string => {
    const first = digits.filter((x) => x !== '0');
    const len = first.length ? 1 + Math.floor(rng() * most) : 1;
    if (len === 1) return d;
    const at = d === '0' ? 1 + Math.floor(rng() * (len - 1)) : Math.floor(rng() * len);
    return Array.from({ length: len }, (_, i) => (i === at ? d : pick(rng, i === 0 ? first : digits))).join('');
  };
  const symbolWith = (c: string): string => {
    const forms = (SYMBOL_FORMS[c] ?? []).filter((f) => [...f].every((x) => (x === 'N' ? digits.length > 0 : /[WV]/.test(x) || keySet.has(x))));
    return [...(forms.length ? pick(rng, forms) : `${c}W`)].map((x) => (x === 'N' ? numberWith(pick(rng, digits), 2) : /[WV]/.test(x) ? shortWord() : x)).join('');
  };
  const isExtraWord = (w: string) => [...w].some((c) => extras.includes(c));
  const special: string[] = [];
  const addSpecial = (c: string) => {
    for (let tries = 0; tries < 60; tries++) {
      const w = digits.includes(c) ? numberWith(c, 4) : symbolWith(c);
      if (chosen.has(w) || missed.includes(w)) continue;
      chosen.add(w);
      special.push(w);
      return;
    }
  };
  if (extras.includes(focus)) {
    for (let n = missed.filter((w) => w.includes(focus)).length; n < FOCUS_EXTRAS; n++) addSpecial(focus);
  }
  // one more from the rest, so those already learned stay in practice
  const others = extras.filter((k) => k !== focus);
  if (stage !== 'letters' && others.length && !missed.some((w) => isExtraWord(w) && !w.includes(focus))) addSpecial(pick(rng, others));
  // a line of letter combinations has no word to spare for it
  const size = LINE_WORDS + (stage === 'ngrams' && !extras.includes(focus) ? special.length : 0);
  const remaining = () => size - missed.length - special.length - body.length;

  const contrast = input.contrast && input.contrast.every((c) => letters.has(c)) ? input.contrast : null;
  if (contrast) {
    const [a, b] = contrast;
    for (let i = 0; i < CONTRAST_WORDS && remaining() > 0; i++) add(candidate(i % 2 === 0 ? a + b : b + a));
  }
  if (letters.has(focus)) {
    let withFocus = body.filter((w) => w.includes(focus)).length;
    while (withFocus < MIN_FOCUS_WORDS && remaining() > 0) {
      add(candidate(focus));
      withFocus++;
    }
  }
  if (stage === 'ngrams') {
    const grams = input.ngrams.filter((g) => [...g].every((c) => letters.has(c)));
    let n = 0;
    while (grams.length && n < MIN_NGRAM_WORDS && remaining() > 0) {
      add(candidate(pick(rng, grams)));
      n++;
    }
  }
  // words that are here for nothing in particular, so another can take their place
  const filler = new Set<string>();
  while (remaining() > 0) {
    const w = candidate(null);
    filler.add(w);
    add(w);
  }

  const punct = keys.filter((k) => needsSpeed(k) && !letters.has(k));
  const contracted = new Set<string>();
  const decorated = body.map((w, i) => {
    let out = w;
    for (const p of shuffle(rng, punct)) {
      if (rng() >= (p === focus ? P_PUNCT_FOCUS : P_PUNCT)) continue;
      if (p === "'") {
        const fits = CONTRACTIONS.filter((c) => !contracted.has(c) && !missed.includes(c) && typeable(c));
        if (fits.length && filler.has(w)) {
          out = pick(rng, fits);
          contracted.add(out);
        } else if (!fits.length && p === focus) {
          // on the home row (some small boards) no contraction can be typed yet, so quote the word
          out = `'${w}'`;
        } else continue;
      } else if (p === '/') {
        const other = [...body.slice(i + 1), ...body.slice(0, i)].find((o) => o.length <= MAX_JOINED);
        if (w.length > MAX_JOINED || other === undefined) continue;
        out = `${w}/${other}`;
      } else {
        out = out + p;
      }
      break;
    }
    if (stage === 'shift') {
      if (rng() < P_CAPITAL) out = out[0].toUpperCase() + out.slice(1);
      const shiftable = punct.filter((p) => SHIFTED[p]);
      if (shiftable.length && rng() < P_SHIFTED_PUNCT) out += SHIFTED[pick(rng, shiftable)];
    }
    return out;
  });

  // Keep words distinct after decoration (a '/' join can repeat a neighbour).
  const seen = new Set<string>();
  const final = [...missed, ...decorated].map((w) => {
    let x = w;
    while (seen.has(x)) x = candidate(null);
    seen.add(x);
    return x;
  });
  const plain = shuffle(rng, final);
  if (!special.length && !plain.some(isExtraWord)) return plain;
  // numbers and symbols go between the words, each after one
  const words = plain.filter((w) => !isExtraWord(w));
  const rest = shuffle(rng, [...special, ...plain.filter(isExtraWord)]);
  const after = new Set(shuffle(rng, words.map((_, i) => i)).slice(0, rest.length));
  return [...words.flatMap((w, i) => (after.has(i) ? [w, rest.pop()!] : [w])), ...rest];
}

function reverseShift(c: string): string {
  for (const [k, v] of Object.entries(SHIFTED)) if (v === c) return k;
  return c;
}
