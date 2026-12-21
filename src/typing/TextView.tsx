import { useMemo, type ReactNode } from 'react';
import { isModifierMiss, type EngineView, type StrokeResult } from './engine';
import { lineStarts, visibleLines } from './lines';
import { LABEL_TEXT } from './types';

type CharState = 'correct' | 'incorrect' | 'extra' | 'pending' | 'cursor';

const STATE_CLASS: Record<CharState, string> = {
  correct: 'text-zinc-100',
  incorrect: 'text-rose-400 underline decoration-rose-400/60',
  extra: 'text-rose-400/70',
  pending: 'text-zinc-500',
  cursor: 'text-zinc-500 border-b-2 border-amber-400',
};

function Word({ target, typed, active }: { target: string; typed: string; active: boolean }) {
  const chars: { c: string; state: CharState }[] = [];
  for (let i = 0; i < Math.max(target.length, typed.length); i++) {
    if (i < typed.length) {
      if (i >= target.length) chars.push({ c: typed[i], state: 'extra' });
      else chars.push({ c: target[i], state: typed[i] === target[i] ? 'correct' : 'incorrect' });
    } else {
      chars.push({ c: target[i], state: active && i === typed.length ? 'cursor' : 'pending' });
    }
  }
  return (
    <span className="inline-block mr-[0.6em]">
      {chars.map((ch, i) => (
        <span key={i} data-state={ch.state} className={STATE_CLASS[ch.state]}>
          {ch.c}
        </span>
      ))}
      {active && typed.length >= target.length && (
        <span data-state="cursor" className="border-b-2 border-amber-400">
          {' '}
        </span>
      )}
    </span>
  );
}

export function describeResult(r: StrokeResult | null): string | null {
  if (!r || r.stroke.kind !== 'char') return null;
  const parts: string[] = [];
  if (!r.correct && r.label) parts.push(LABEL_TEXT[r.label]);
  if (isModifierMiss(r)) {
    const sameLetter = r.stroke.ch !== null && r.expected !== null && r.stroke.ch.toLowerCase() === r.expected.toLowerCase();
    parts.push(r.shifted ? 'missed Shift' : sameLetter ? 'Shift or Caps Lock on' : 'wrong layer');
  }
  if (r.crossedGap) parts.push('crossed the gap');
  if (r.drift) parts.push('hand drift');
  if (r.sameHandShift) parts.push('same-hand Shift');
  return parts.length ? parts.join(', ') : null;
}

/** Characters per line: the text area is 60ch wide, the rest leaves room for extra letters typed past a word. */
const LINE_CHARS = 54;
const VISIBLE_LINES = 3;

// the size follows the column (60ch of mono is about 36em), at most text-2xl, so a full line always fits
const WORDS = 'font-mono text-[length:clamp(0.5rem,calc(100cqw/36),1.5rem)] leading-relaxed';
// always three lines tall (leading-relaxed is 1.625); on the smallest windows, as tall as the calendar Stats puts here
const LINES_HEIGHT = `max(4.5rem, ${VISIBLE_LINES * 1.625}em)`;

/** The space the words take, for a screen without them: what comes under it lands where the practice screens have it. */
export function WordsSpace({ children }: { children?: ReactNode }) {
  return (
    // the error line (h-6 mb-3) and the lines of words, as TextView lays them out
    <div data-words-space className={WORDS} style={{ height: `calc(2.25rem + ${LINES_HEIGHT})` }}>
      <div className="font-sans text-base">{children}</div>
    </div>
  );
}

export function TextView({ view }: { view: EngineView; mode: 'free' | 'stop' }) {
  const wordCount = view.words.length;
  // the engine appends to the same array, so the length is part of the key
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const starts = useMemo(() => lineStarts(view.words, LINE_CHARS), [view.words, wordCount]);
  const [first, end] = visibleLines(starts, view.wordIndex, VISIBLE_LINES);
  const note = describeResult(view.lastResult);
  const lines: number[][] = [];
  for (let l = first; l < end; l++) {
    const from = starts[l];
    const to = starts[l + 1] ?? wordCount;
    lines.push(Array.from({ length: to - from }, (_, j) => from + j));
  }
  return (
    <div className={WORDS}>
      <div className="h-6 mb-3 text-sm text-amber-300/90" aria-live="polite" data-testid="error-label">
        {note}
      </div>
      {/* a fixed height, so a short lesson line leaves the board where Endless has it */}
      <div className="max-w-[60ch]" style={{ minHeight: LINES_HEIGHT }}>
        {lines.map((idxs) => (
          <div key={idxs[0]} data-testid="text-line" className="whitespace-nowrap">
            {idxs.map((i) => {
              const target = view.words[i];
              const typed = i < view.wordIndex ? (view.committed[i]?.typed ?? target) : i === view.wordIndex ? view.buffer : '';
              return <Word key={i} target={target} typed={typed} active={i === view.wordIndex} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
