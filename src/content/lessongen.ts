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
  words?: string[];
}

const LINE_WORDS = 10;
const MIN_FOCUS_WORDS = 5;
const MIN_NGRAM_WORDS = 5;
const MIN_REAL_WORDS = 30;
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
  const dictionary = (input.words ?? WORDS).filter((w) => w.length >= 2 && [...w].every((c) => letters.has(c)));
  const useReal = dictionary.length >= MIN_REAL_WORDS;
  const chosen = new Set<string>();

  const typeable = (w: string) => [...w.toLowerCase()].every((c) => keySet.has(c) || keySet.has(reverseShift(c)));
  const missed = input.missed.filter(typeable).slice(0, MAX_MISSED);

  const candidate = (mustContain: string | null): string => {
    for (let tries = 0; tries < 60; tries++) {
      let w: string;
      if (useReal) {
        const pool = mustContain ? dictionary.filter((d) => d.includes(mustContain)) : dictionary;
        if (!pool.length) break;
        w = weightedPick(rng, pool, pinky);
      } else {
        w = pseudoWord(model(), letters, rng);
        if (mustContain && !w.includes(mustContain)) {
          if (tries < 40) continue;
          const at = Math.floor(rng() * (w.length + 1));
          w = w.slice(0, at) + mustContain + w.slice(at);
        }
      }
      if (!chosen.has(w) && !missed.includes(w)) return w;
    }
    // Last resort: a fresh pseudo-word that is not a repeat.
    let w = pseudoWord(model(), letters, rng) + pick(rng, [...letters]);
    while (chosen.has(w)) w += pick(rng, [...letters]);
    return w;
  };

  const body: string[] = [];
  const add = (w: string) => {
    chosen.add(w);
    body.push(w);
  };
  const remaining = () => LINE_WORDS - missed.length - body.length;

  if (letters.has(focus)) {
    while (body.length < MIN_FOCUS_WORDS && remaining() > 0) add(candidate(focus));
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
