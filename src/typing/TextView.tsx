import { isModifierMiss, type EngineView, type StrokeResult } from './engine';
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

const BEHIND = 12;
const AHEAD = 36;

export function TextView({ view }: { view: EngineView; mode: 'free' | 'stop' }) {
  const start = Math.max(0, view.wordIndex - BEHIND);
  const end = view.wordIndex + AHEAD;
  const note = describeResult(view.lastResult);
  return (
    <div className="font-mono text-2xl leading-relaxed">
      <div className="h-6 mb-3 text-sm text-amber-300/90" aria-live="polite" data-testid="error-label">
        {note}
      </div>
      <div className="max-w-[60ch]">
        {view.words.slice(start, end).map((target, j) => {
          const i = start + j;
          const typed = i < view.wordIndex ? (view.committed[i]?.typed ?? target) : i === view.wordIndex ? view.buffer : '';
          return <Word key={i} target={target} typed={typed} active={i === view.wordIndex} />;
        })}
      </div>
    </div>
  );
}
