import { resolveChar, spatialKey, type Board, type BoardKey } from '../board/keymap';
import { labelWrongKey } from './classify';
import type { Label, Stroke } from './types';

export interface LabeledStroke {
  strokeIndex: number;
  /** Buffer index the char landed at. */
  pos: number;
  expected: string | null;
  correct: boolean;
  label: Label | null;
  crossedGap: boolean;
  expectedKey: BoardKey | null;
  typedKey: BoardKey | null;
}

/**
 * Labels every char stroke typed for one target word (free mode).
 * Only the first error of a misaligned run gets a spatial label.
 */
export function labelWord(board: Board, target: string, strokes: Stroke[], committed: boolean): LabeledStroke[] {
  const out: LabeledStroke[] = [];
  let buffer = '';
  const bufEntries: number[] = [];
  let runStart: number | null = null;

  strokes.forEach((stroke, strokeIndex) => {
    if (stroke.kind === 'backspace') {
      if (buffer.length === 0) return;
      buffer = buffer.slice(0, -1);
      bufEntries.pop();
      if (runStart !== null && buffer.length <= runStart) runStart = null;
      return;
    }
    if (stroke.kind === 'clear-word') {
      buffer = '';
      bufEntries.length = 0;
      runStart = null;
      return;
    }
    const typed = stroke.ch ?? '';
    const p = buffer.length;
    const expected = p < target.length ? target[p] : null;
    const expectedKey = expected !== null ? (resolveChar(board, expected)?.key ?? null) : null;
    const typedKey = spatialKey(board, stroke.code, stroke.shiftSide !== 'none', expectedKey);
    const entry: LabeledStroke = {
      strokeIndex,
      pos: p,
      expected,
      correct: false,
      label: null,
      crossedGap: false,
      expectedKey,
      typedKey,
    };

    if (runStart === null) {
      if (expected !== null && typed === expected) {
        entry.correct = true;
      } else if (expected === null) {
        entry.label = 'extra';
        runStart = p;
      } else {
        runStart = p;
        if (p > 0 && typed === buffer[p - 1]) {
          entry.label = 'extra';
        } else {
          const next = p + 1 < target.length ? target[p + 1] : null;
          const c = labelWrongKey(board, expectedKey, typedKey, typed, next);
          entry.label = c.label;
          entry.crossedGap = c.crossedGap;
        }
      }
    } else if (expected !== null && p > runStart + 1 && typed === expected && buffer[p - 1] === target[p - 1]) {
      // Two strokes in a row on their own places: the typing is back in step, and both were right.
      entry.correct = true;
      const before = out[bufEntries[p - 1]];
      before.correct = true;
      before.label = null;
      before.crossedGap = false;
      runStart = null;
    } else if (p > 0 && buffer[p - 1] === target[p] && typed === target[p - 1]) {
      entry.label = 'transposition';
      out[bufEntries[p - 1]].label = 'transposition';
      out[bufEntries[p - 1]].crossedGap = false;
      runStart = null;
    } else if (p === runStart + 1 && typed === target[p] && out[bufEntries[runStart]].label !== 'extra') {
      // A substitution: the very next stroke lands on its own target, so the text never went out of step.
      entry.correct = true;
      runStart = null;
    } else {
      entry.label = 'cascade';
    }

    out.push(entry);
    buffer += typed;
    bufEntries.push(out.length - 1);
  });

  if (committed && runStart !== null && buffer.length === target.length - 1) {
    for (let i = runStart; i < target.length; i++) {
      if (target.slice(0, i) + target.slice(i + 1) === buffer) {
        const first = out[bufEntries[runStart]];
        first.label = 'skipped';
        first.crossedGap = false;
        break;
      }
    }
  }
  return out;
}
