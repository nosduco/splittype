import { useId } from 'react';
import { useKeymap } from './KeymapContext';

export const LAYOUT_NOT_US = 'Keyboard layout is not US English: finger and hand coaching is off.';
export const LAYOUT_FIX = 'To turn it back on, switch your computer to US English and type a few words. If it stays off, set up your board again.';

const DOT_CLASS = { error: 'bg-rose-400', layout: 'bg-amber-300' } as const;

function Gear() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

/** Opens Settings. A dot marks a board problem, and hover or focus then says what it is. */
export function SettingsCog({ current, onOpen }: { current: boolean; onOpen(): void }) {
  const { profile, error } = useKeymap();
  const cardId = useId();
  const layoutOff = !!profile && !profile.layoutTrusted;
  const dot = error ? 'error' : layoutOff ? 'layout' : undefined;
  return (
    <span className="group relative">
      <button
        type="button"
        aria-label="Settings"
        aria-current={current ? 'page' : undefined}
        aria-describedby={dot && cardId}
        data-dot={dot}
        className={`relative flex h-8 w-8 items-center justify-center rounded ${current ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
        onClick={(e) => {
          e.currentTarget.blur();
          onOpen();
        }}
      >
        <Gear />
        {dot && <span className={`absolute right-1 top-1 h-2 w-2 rounded-full ${DOT_CLASS[dot]}`} />}
      </button>
      {dot && (
        <span
          id={cardId}
          role="tooltip"
          className="invisible absolute right-0 top-full z-10 mt-2 w-72 max-sm:w-52 space-y-1 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-300 opacity-0 shadow-lg group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 motion-safe:transition-opacity"
        >
          {layoutOff && <span className="block text-amber-300">{LAYOUT_NOT_US}</span>}
          {error && <span className="block text-rose-400">{error}</span>}
        </span>
      )}
    </span>
  );
}
