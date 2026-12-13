import type { Rng } from './rng';

export type Markov = Map<string, Map<string, number>>;

const START = '^';
const END = '$';

/** Order-2 character model over the word list. */
export function trainMarkov(words: string[]): Markov {
  const m: Markov = new Map();
  for (const w of words) {
    const s = START + START + w + END;
    for (let i = 2; i < s.length; i++) {
      const ctx = s.slice(i - 2, i);
      const next = m.get(ctx) ?? new Map<string, number>();
      next.set(s[i], (next.get(s[i]) ?? 0) + 1);
      m.set(ctx, next);
    }
  }
  return m;
}

export function pseudoWord(m: Markov, allowed: Set<string>, rng: Rng, minLen = 3, maxLen = 6): string {
  const letters = [...allowed];
  let w = '';
  let ctx = START + START;
  while (w.length < maxLen) {
    const options = [...(m.get(ctx)?.entries() ?? [])].filter(
      ([c]) => allowed.has(c) || (c === END && w.length >= minLen),
    );
    let c: string;
    if (!options.length) {
      c = letters[Math.floor(rng() * letters.length)];
    } else {
      const total = options.reduce((s, [, n]) => s + n, 0);
      let r = rng() * total;
      c = options[options.length - 1][0];
      for (const [opt, n] of options) {
        r -= n;
        if (r <= 0) {
          c = opt;
          break;
        }
      }
    }
    if (c === END) break;
    w += c;
    ctx = ctx[1] + c;
  }
  return w;
}
