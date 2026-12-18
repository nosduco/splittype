/**
 * Labels for a wrong key at the expected position. `wrong-key` is the honest fallback when the board
 * model cannot back a technique label (untrusted OS layout, unknown or ambiguous key): it still counts
 * as a miss on the expected key, but claims nothing about hand or finger.
 */
export type SpatialLabel = 'wrong-hand' | 'reach-miss' | 'wrong-finger' | 'stray' | 'rollover' | 'wrong-key';
export type SequenceLabel = 'transposition' | 'extra' | 'skipped' | 'cascade';
export type Label = SpatialLabel | SequenceLabel;
export type ShiftSide = 'none' | 'L' | 'R' | 'both';

export interface Stroke {
  t: number;
  code: string;
  kind: 'char' | 'backspace' | 'clear-word';
  ch: string | null;
  shiftSide: ShiftSide;
}

export const SPATIAL_LABELS: readonly SpatialLabel[] = ['wrong-hand', 'reach-miss', 'wrong-finger', 'stray', 'rollover', 'wrong-key'];

export function isSpatial(label: Label | null): label is SpatialLabel {
  return label !== null && (SPATIAL_LABELS as readonly string[]).includes(label);
}

export const LABEL_TEXT: Record<Label, string> = {
  'wrong-hand': 'wrong hand',
  'reach-miss': 'reach miss',
  'wrong-finger': 'wrong finger',
  stray: 'stray',
  rollover: 'rollover',
  'wrong-key': 'wrong key',
  transposition: 'transposition',
  extra: 'extra',
  skipped: 'skipped',
  cascade: 'out of step',
};
