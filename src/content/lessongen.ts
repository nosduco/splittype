import type { LessonProgress } from '../lessons/curriculum';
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
const LESSON_WORDS = [...WORDS, ...HOME_ROW_WORDS];

const LINE_WORDS = 10;
const MIN_FOCUS_WORDS = 5;
const MIN_NGRAM_WORDS = 5;
const CONTRAST_WORDS = 3;
const MIN_REAL_WORDS = 20;
const MAX_MISSED = 3;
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
        const pool = mustContain ? dictionary.filter((d) => d.includes(mustContain)) : dictionary;
        if (pool.length) w = weightedPick(rng, pool, pinky);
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
  const remaining = () => LINE_WORDS - missed.length - body.length;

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
  while (remaining() > 0) add(candidate(null));

  const punct = keys.filter((k) => !/^[a-z]$/.test(k));
  const decorated = body.map((w, i) => {
    let out = w;
    for (const p of shuffle(rng, punct)) {
      if (rng() >= (p === focus ? P_PUNCT_FOCUS : P_PUNCT)) continue;
      if (p === "'") {
        if (!letters.has('s')) continue;
        out = `${out}'s`;
      } else if (p === '/') {
        const other = body[(i + 1) % body.length];
        out = `${out}/${other === out ? w : other}`;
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
  return shuffle(rng, final);
}

function reverseShift(c: string): string {
  for (const [k, v] of Object.entries(SHIFTED)) if (v === c) return k;
  return c;
}
