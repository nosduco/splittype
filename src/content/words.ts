import raw from './data/words.txt?raw';

/** Common English words in frequency order. Source and terms: data/README.md. */
export const WORDS: string[] = raw
  .split('\n')
  .map((w) => w.trim())
  .filter((w) => /^[a-z]+$/.test(w) && (w.length >= 2 || w === 'a' || w === 'i'));
