import type { KeyPos } from '../board/geometry';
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
  if (typed.hand !== expected.hand) {
    return { label: 'wrong-hand', crossedGap: typed.col >= 5 && expected.col >= 5 };
  }
  if (typed.finger === expected.finger && typed.finger !== 'thumb') return { label: 'reach-miss', crossedGap: false };
  if (typed.row === expected.row) return { label: 'wrong-finger', crossedGap: false };
  return { label: 'stray', crossedGap: false };
}
