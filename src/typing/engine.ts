import { resolveChar, spatialKey, type Board, type BoardKey } from '../board/keymap';
import { labelWord, type LabeledStroke } from './align';
import { labelWrongKey } from './classify';
import { markDrift } from './drift';
import type { Label, Stroke } from './types';

export interface StrokeResult {
  stroke: Stroke;
  expected: string | null;
  correct: boolean;
  label: Label | null;
  crossedGap: boolean;
  drift: boolean;
  sameHandShift: boolean;
  /** The expected char needs Shift. */
  shifted: boolean;
  latencyMs: number | null;
  wordIndex: number;
  pos: number;
  expectedKey: BoardKey | null;
  typedKey: BoardKey | null;
}

export interface CommittedWord {
  target: string;
  typed: string;
  correctChars: number;
  uncorrected: number;
  results: StrokeResult[];
  endedAt: number;
}

export interface EngineView {
  words: string[];
  wordIndex: number;
  buffer: string;
  liveLabels: LabeledStroke[];
  committed: CommittedWord[];
  lastResult: StrokeResult | null;
}

export interface Engine {
  view(): EngineView;
  apply(s: Stroke): StrokeResult | null;
  append(words: string[]): void;
  subscribe(fn: () => void): () => void;
  nextChar(): string | null;
  /** Results of the word being typed, with their current labels. */
  pending(): StrokeResult[];
}

export interface EngineOptions {
  strictShift: boolean;
  /** Stop mode: a mistake sends the cursor back to the word's first letter, to retype it cleanly. */
  restartWordOnError?: boolean;
  idleMs: number;
}

const DRIFT_WINDOW = 30;
const MAX_EXTRA = 8;

/** A wrong stroke that landed on the expected physical key: only the Shift or layer was wrong. */
export function isModifierMiss(r: StrokeResult): boolean {
  return (
    !r.correct &&
    r.stroke.kind === 'char' &&
    r.stroke.ch !== r.expected &&
    r.expectedKey !== null &&
    r.typedKey !== null &&
    r.expectedKey.id === r.typedKey.id
  );
}

export function createEngine(board: Board, mode: 'free' | 'stop', initialWords: string[], opts: EngineOptions): Engine {
  const words = [...initialWords];
  const committed: CommittedWord[] = [];
  const listeners = new Set<() => void>();
  let wordIndex = 0;
  let buffer = '';
  let wordStrokes: Stroke[] = [];
  let wordResults: StrokeResult[] = [];
  let liveLabels: LabeledStroke[] = [];
  let lastResult: StrokeResult | null = null;
  let prevCharT: number | null = null;
  let recentChars: StrokeResult[] = [];
  let cachedView: EngineView | null = null;
  // stop mode cursor inside the current word
  let stopPos = 0;
  // stop mode: a mistake was made and the letter to type next has not been hit yet
  let missed = false;

  const routeCache = new Map<string, ReturnType<typeof resolveChar>>();
  const route = (c: string) => {
    if (!routeCache.has(c)) routeCache.set(c, resolveChar(board, c));
    return routeCache.get(c)!;
  };

  function latency(t: number): number | null {
    const l = prevCharT === null || t - prevCharT > opts.idleMs ? null : t - prevCharT;
    prevCharT = t;
    return l;
  }

  function shiftInfo(expected: string | null, stroke: Stroke): { shifted: boolean; sameHandShift: boolean } {
    if (expected === null) return { shifted: false, sameHandShift: false };
    const r = route(expected);
    if (!r || r.shift === 'none') return { shifted: false, sameHandShift: false };
    if (r.shift === 'any' || stroke.ch !== expected || !board.layoutTrusted) return { shifted: true, sameHandShift: false };
    const wrongSide = r.shift === 'L' ? 'R' : 'L';
    return { shifted: true, sameHandShift: stroke.shiftSide === wrongSide };
  }

  function nonChar(stroke: Stroke): StrokeResult {
    return {
      stroke,
      expected: null,
      correct: true,
      label: null,
      crossedGap: false,
      drift: false,
      sameHandShift: false,
      shifted: false,
      latencyMs: null,
      wordIndex,
      pos: buffer.length,
      expectedKey: null,
      typedKey: null,
    };
  }

  function updateDrift(current: StrokeResult[]) {
    if (!board.layoutTrusted) return;
    const window = [...recentChars, ...current].slice(-DRIFT_WINDOW);
    const flags = markDrift(window);
    const offset = window.length - current.length;
    current.forEach((r, i) => {
      if (offset + i >= 0) r.drift = flags[offset + i];
    });
  }

  function pushRecent(results: StrokeResult[]) {
    recentChars = [...recentChars, ...results.filter((r) => r.stroke.kind === 'char')].slice(-DRIFT_WINDOW);
  }

  /** Free mode: rebuild the current word's results from the latest labels. */
  function relabelFree(isCommit: boolean, latencies: (number | null)[]) {
    const target = words[wordIndex] ?? '';
    liveLabels = labelWord(board, target, wordStrokes, isCommit);
    let li = 0;
    let ci = 0;
    wordResults = wordStrokes.map((stroke) => {
      if (stroke.kind !== 'char') return { ...nonChar(stroke), pos: 0 };
      const l = liveLabels[li++];
      const lat = latencies[ci++];
      return {
        stroke,
        expected: l.expected,
        correct: l.correct,
        label: l.label,
        crossedGap: l.crossedGap,
        drift: false,
        ...shiftInfo(l.expected, stroke),
        latencyMs: lat,
        wordIndex,
        pos: l.pos,
        expectedKey: l.expectedKey,
        typedKey: l.typedKey,
      };
    });
    updateDrift(wordResults.filter((r) => r.stroke.kind === 'char'));
  }

  let wordLatencies: (number | null)[] = [];

  function commitWord(endedAt: number, extra: StrokeResult[]) {
    const target = words[wordIndex] ?? '';
    let correctChars = 0;
    let mismatched = 0;
    for (let i = 0; i < Math.max(target.length, buffer.length); i++) {
      if (target[i] !== undefined && buffer[i] === target[i]) correctChars++;
      else mismatched++;
    }
    const results = [...wordResults, ...extra];
    if (mode === 'free') pushRecent(results);
    committed.push({ target, typed: buffer, correctChars, uncorrected: mismatched, results, endedAt });
    wordIndex++;
    buffer = '';
    wordStrokes = [];
    wordResults = [];
    wordLatencies = [];
    liveLabels = [];
    stopPos = 0;
  }

  function applyFree(stroke: Stroke): StrokeResult | null {
    const target = words[wordIndex] ?? '';
    if (stroke.kind === 'backspace' || stroke.kind === 'clear-word') {
      if (buffer.length === 0) return null;
      buffer = stroke.kind === 'backspace' ? buffer.slice(0, -1) : '';
      wordStrokes.push(stroke);
      relabelFree(false, wordLatencies);
      return wordResults[wordResults.length - 1];
    }
    if (stroke.ch === ' ') {
      if (buffer.length === 0) return null;
      const lat = latency(stroke.t);
      relabelFree(true, wordLatencies);
      const spaceResult: StrokeResult = {
        ...nonChar(stroke),
        expected: ' ',
        correct: buffer === target,
        latencyMs: lat,
        pos: buffer.length,
        expectedKey: route(' ')?.key ?? null,
        typedKey: route(' ')?.key ?? null,
      };
      commitWord(stroke.t, [spaceResult]);
      return spaceResult;
    }
    if (buffer.length >= target.length + MAX_EXTRA) return null;
    wordLatencies.push(latency(stroke.t));
    wordStrokes.push(stroke);
    buffer += stroke.ch ?? '';
    relabelFree(false, wordLatencies);
    return wordResults[wordResults.length - 1];
  }

  function applyStop(stroke: Stroke): StrokeResult | null {
    if (stroke.kind !== 'char') return nonChar(stroke);
    const target = words[wordIndex];
    if (target === undefined) return null;
    if (stroke.ch === ' ' && stopPos === 0) return null;
    const atSpace = stopPos === target.length;
    const isLastWord = wordIndex === words.length - 1;
    if (atSpace && isLastWord) return null;
    const expected = atSpace ? ' ' : target[stopPos];
    const next = atSpace ? (words[wordIndex + 1]?.[0] ?? null) : (target[stopPos + 1] ?? (isLastWord ? null : ' '));
    const expectedKey = route(expected)?.key ?? null;
    const typedKey = spatialKey(board, stroke.code, stroke.shiftSide !== 'none', expectedKey);
    const { shifted, sameHandShift } = shiftInfo(expected, stroke);
    const typedRight = stroke.ch === expected;
    const correct = typedRight && !(opts.strictShift && sameHandShift);
    // Fingers run ahead: the keys after a mistake were meant for the letters after it, so they say nothing
    // about the letter the cursor went back to.
    if (missed && !correct) return null;
    missed = !correct;
    let label: Label | null = null;
    let crossedGap = false;
    if (!typedRight && stopPos > 0 && stroke.ch === target[stopPos - 1]) {
      label = 'extra'; // the letter before, once more: a double press, not a wrong finger
    } else if (!typedRight) {
      const c = labelWrongKey(board, expectedKey, typedKey, stroke.ch ?? '', next);
      label = c.label;
      crossedGap = c.crossedGap;
    }
    const result: StrokeResult = {
      stroke,
      expected,
      correct,
      label,
      crossedGap,
      drift: false,
      sameHandShift,
      shifted,
      latencyMs: latency(stroke.t),
      wordIndex,
      pos: stopPos,
      expectedKey,
      typedKey,
    };
    wordResults.push(result);
    updateDrift([result]);
    recentChars = [...recentChars, result].slice(-DRIFT_WINDOW);
    if (!correct) {
      if (opts.restartWordOnError) {
        stopPos = 0;
        buffer = '';
        // the time to notice the mistake is not the first letter's speed
        prevCharT = null;
      }
      return result;
    }
    if (atSpace) {
      buffer = target;
      commitWord(stroke.t, []);
    } else {
      stopPos++;
      buffer = target.slice(0, stopPos);
      if (stopPos === target.length && isLastWord) commitWord(stroke.t, []);
    }
    return result;
  }

  function notify() {
    cachedView = null;
    listeners.forEach((fn) => fn());
  }

  return {
    view() {
      if (!cachedView) {
        cachedView = { words, wordIndex, buffer, liveLabels, committed, lastResult };
      }
      return cachedView;
    },
    apply(stroke) {
      const r = mode === 'free' ? applyFree(stroke) : applyStop(stroke);
      if (r) {
        // Backspace has nothing to say about a mistake, so the note about the last one stays
        if (r.stroke.kind === 'char') lastResult = r;
        notify();
      }
      return r;
    },
    append(more) {
      words.push(...more);
      notify();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    pending: () => [...wordResults],
    nextChar() {
      const target = words[wordIndex];
      if (target === undefined) return null;
      if (mode === 'free') return target[buffer.length] ?? ' ';
      if (stopPos < target.length) return target[stopPos];
      return wordIndex < words.length - 1 ? ' ' : null;
    },
  };
}
