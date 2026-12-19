import { useId } from 'react';
import { useKeymap, type KeymapContextValue } from './KeymapContext';

export const LAYOUT_NOT_US = 'Keyboard layout is not US English: finger and hand coaching is off.';

const hhmm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** The one-line board summary the header used to show, now the first line of the cog's card. */
export function boardLine({ profile, source, readAt }: Pick<KeymapContextValue, 'profile' | 'source' | 'readAt'>): string {
  if (profile?.source === 'manual') return `Board: ${profile.name}`;
  if (profile?.source === 'vial' || profile?.source === 'via')
    return `Board: ${profile.name}${source === 'device' && readAt ? ` (read ${hhmm(readAt)})` : ''}`;
  if (source === 'snapshot') return 'Keymap: bundled snapshot';
  if (source === 'cached') return `Keymap: cached from board (read ${readAt ? hhmm(readAt) : '?'})`;
  return `Keymap: board (read ${readAt ? hhmm(readAt) : '?'})`;
}

const DOT_CLASS = { error: 'bg-rose-400', layout: 'bg-amber-300' } as const;

function Gear() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

/** Opens Settings. Hover or focus shows the board, its layout warning and the last board error. */
export function SettingsCog({ current, onOpen }: { current: boolean; onOpen(): void }) {
  const keymap = useKeymap();
  const { profile, error } = keymap;
  const cardId = useId();
  const layoutOff = !!profile && !profile.layoutTrusted;
  const dot = error ? 'error' : layoutOff ? 'layout' : undefined;
  return (
    <span className="group relative">
      <button
        type="button"
        aria-label="Settings"
        aria-current={current ? 'page' : undefined}
        aria-describedby={cardId}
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
      <span
        id={cardId}
        role="tooltip"
        className="invisible absolute right-0 top-full z-10 mt-2 w-72 space-y-1 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-300 opacity-0 shadow-lg group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 motion-safe:transition-opacity"
      >
        <span className="block">{boardLine(keymap)}</span>
        {layoutOff && <span className="block text-amber-300">{LAYOUT_NOT_US}</span>}
        {error && <span className="block text-rose-400">{error}</span>}
      </span>
    </span>
  );
}
