import { CODE_SNIPPETS } from './codesnippets';
import { pick, type Rng } from './rng';
import { WORDS } from './words';

export interface EndlessOptions {
  capitals: boolean;
  punctuation: boolean;
  numbers: boolean;
  code: boolean;
}

const POOL_SIZE = 1000;
const P_CAPITAL = 0.25;
const P_NUMBER = 0.1;
const P_COMMA = 0.1;
const P_EXTRA = 0.03;

const capitalize = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

function randomNumber(rng: Rng): string {
  const len = 1 + Math.floor(rng() * 4);
  let s = String(len === 1 ? Math.floor(rng() * 10) : 1 + Math.floor(rng() * 9));
  while (s.length < len) s += String(Math.floor(rng() * 10));
  return s;
}

function terminal(rng: Rng): string {
  const r = rng() * 10;
  return r < 8 ? '.' : r < 9 ? '?' : '!';
}

export function createEndlessSource(opts: EndlessOptions, rng: Rng, words: string[] = WORDS): { next(n: number): string[] } {
  const pool = words.slice(0, POOL_SIZE);
  const allCode = CODE_SNIPPETS.flatMap((s) => s.lines);
  let codeQueue: string[] = [];
  let sentenceLeft = 0;

  function codeToken(): string {
    while (codeQueue.length === 0) {
      codeQueue = pick(rng, allCode).trim().split(' ').filter(Boolean);
    }
    return codeQueue.shift()!;
  }

  function proseToken(): string[] {
    let w = opts.numbers && rng() < P_NUMBER ? randomNumber(rng) : pick(rng, pool);
    if (!opts.punctuation) {
      return [opts.capitals && rng() < P_CAPITAL ? capitalize(w) : w];
    }
    const out: string[] = [];
    if (sentenceLeft === 0) {
      sentenceLeft = 5 + Math.floor(rng() * 11);
      if (opts.capitals) w = capitalize(w);
    }
    sentenceLeft--;
    if (sentenceLeft === 0) {
      w += terminal(rng);
    } else {
      if (rng() < P_COMMA) w += ',';
      else if (rng() < P_EXTRA) w += ';';
      else if (rng() < P_EXTRA) w += ':';
    }
    if (rng() < P_EXTRA) w = `"${w}"`;
    else if (rng() < P_EXTRA) w = `(${w})`;
    if (rng() < P_EXTRA) out.push('-');
    out.push(w);
    return out;
  }

  return {
    next(n) {
      const out: string[] = [];
      while (out.length < n) {
        if (opts.code) out.push(codeToken());
        else out.push(...proseToken());
      }
      return out.slice(0, n);
    },
  };
}
