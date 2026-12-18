import type { KeyPos } from '../board/geometry';
import { isSpatial, type Label } from './types';

interface DriftItem {
  correct: boolean;
  label: Label | null;
  expectedKey: KeyPos | null;
  typedKey: KeyPos | null;
}

const MAX_CORRECT_BETWEEN = 2;

/**
 * Hand drift: consecutive same-hand spatial errors with the same non-zero
 * column offset, at most 2 correct strokes apart.
 */
export function markDrift(items: DriftItem[]): boolean[] {
  const flags = items.map(() => false);
  let prev: { hand: string; offset: number } | null = null;
  let correctSince = 0;

  items.forEach((item, i) => {
    if (item.correct) {
      correctSince++;
      return;
    }
    const e = item.expectedKey;
    const t = item.typedKey;
    const counts =
      isSpatial(item.label) &&
      item.label !== 'rollover' &&
      item.label !== 'wrong-key' &&
      e !== null &&
      t !== null &&
      e.hand === t.hand &&
      e.finger !== 'thumb' &&
      t.finger !== 'thumb' &&
      t.col !== e.col;
    if (!counts) return;
    const offset = t!.col - e!.col;
    if (prev && prev.hand === e!.hand && prev.offset === offset && correctSince <= MAX_CORRECT_BETWEEN) {
      flags[i] = true;
    }
    prev = { hand: e!.hand, offset };
    correctSince = 0;
  });
  return flags;
}
