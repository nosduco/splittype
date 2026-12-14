/**
 * Fixed line layout for the typing text. Lines are packed by character count (the text is
 * monospace, a word plus its gap is length + 1 characters) and never wrap in the browser, so
 * a word stays where it is until its whole line scrolls away.
 */

/** Index of the first word of each line. Appending words never changes an earlier entry. */
export function lineStarts(words: string[], maxChars: number): number[] {
  const starts: number[] = [];
  let used = Infinity;
  for (let i = 0; i < words.length; i++) {
    const need = words[i].length + 1;
    if (used + need - 1 > maxChars) {
      starts.push(i);
      used = need;
    } else {
      used += need;
    }
  }
  return starts;
}

function lineOf(starts: number[], wordIndex: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= wordIndex) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * The lines to show, as [first, end) line indexes: the first `count` lines until the cursor
 * reaches the third line, then one line behind the cursor's line and the rest ahead.
 */
export function visibleLines(starts: number[], wordIndex: number, count: number): [number, number] {
  const first = Math.max(0, lineOf(starts, wordIndex) - 1);
  return [first, Math.min(starts.length, first + count)];
}
