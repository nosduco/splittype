import type { KeyPos } from '../board/geometry';
import type { Board } from '../board/keymap';
import type { SpatialLabel } from './types';

export function classifySpatial(
  expected: KeyPos,
  typed: KeyPos,
  typedChar: string,
  nextExpected: string | null,
): { label: SpatialLabel | null; crossedGap: boolean } {
  // The right key with the wrong Shift or layer: a modifier slip, not a technique error of the letter.
  if (typed.id === expected.id) return { label: null, crossedGap: false };
  if (nextExpected !== null && typedChar === nextExpected) return { label: 'rollover', crossedGap: false };
  // Space for a letter or the other way round is about timing: the thumb was not a wrong hand or finger
  if ((typed.finger === 'thumb') !== (expected.finger === 'thumb')) return { label: 'wrong-key', crossedGap: false };
  if (typed.hand !== expected.hand) {
    return { label: 'wrong-hand', crossedGap: typed.inner && expected.inner };
  }
  if (typed.finger === expected.finger && typed.finger !== 'thumb') return { label: 'reach-miss', crossedGap: false };
  if (typed.row === expected.row) return { label: 'wrong-finger', crossedGap: false };
  return { label: 'stray', crossedGap: false };
}

/**
 * The label for a wrong keypress, claiming only what the board model backs: technique labels need a
 * trusted OS layout and both keys located without ambiguity. Rollover only needs the characters.
 */
export function labelWrongKey(
  board: Board,
  expected: KeyPos | null,
  typed: KeyPos | null,
  typedChar: string,
  nextExpected: string | null,
): { label: SpatialLabel | null; crossedGap: boolean } {
  if (board.layoutTrusted && expected && typed) return classifySpatial(expected, typed, typedChar, nextExpected);
  if (nextExpected !== null && typedChar === nextExpected) return { label: 'rollover', crossedGap: false };
  return { label: 'wrong-key', crossedGap: false };
}
