export type SpatialLabel = 'wrong-hand' | 'reach-miss' | 'wrong-finger' | 'stray' | 'rollover';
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

export const SPATIAL_LABELS: readonly SpatialLabel[] = ['wrong-hand', 'reach-miss', 'wrong-finger', 'stray', 'rollover'];

export function isSpatial(label: Label | null): label is SpatialLabel {
  return label !== null && (SPATIAL_LABELS as readonly string[]).includes(label);
}

export const LABEL_TEXT: Record<Label, string> = {
  'wrong-hand': 'wrong hand',
  'reach-miss': 'reach miss',
  'wrong-finger': 'wrong finger',
  stray: 'stray',
  rollover: 'rollover',
  transposition: 'transposition',
  extra: 'extra',
  skipped: 'skipped',
  cascade: 'out of step',
};
