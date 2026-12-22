import { useEffect, useId, useRef } from 'react';
import type { Settings } from '../settings/settings';
import { ABOUT_PATH } from './pages';

/**
 * The one-time card over the first lesson: the few rules that matter before typing a word.
 * Got it, Enter on it, or Escape closes it; the How it works link opens the full page. Someone who
 * already touch types can have the keys after the home row open together.
 */
export function WelcomeCard({
  settings,
  homeKeys,
  onClose,
  onOpenAll,
  onAbout,
}: {
  settings: Settings;
  /** The letters the index fingers rest on, left then right; empty when the board does not say. */
  homeKeys: string[];
  onClose(): void;
  /** Starts with the home row, then opens every other key at once. */
  onOpenAll(): void;
  onAbout(): void;
}) {
  const titleId = useId();
  const gotIt = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    gotIt.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const accuracy = Math.round(settings.targetAccuracy * 100);
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-zinc-950/70 px-6 motion-safe:animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md space-y-4 rounded-md border border-zinc-800 bg-zinc-900 px-6 py-5 text-sm leading-relaxed text-zinc-300 shadow-lg"
      >
        <h2 id={titleId} className="text-base text-zinc-100">
          How lessons work
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 marker:text-zinc-600">
          <li>
            You start on the home row. New keys unlock two at a time once you know the ones you have ({settings.targetWpm} wpm,{' '}
            {accuracy}% accuracy).
          </li>
          {homeKeys.length === 2 && (
            <li>
              Rest your index fingers on {homeKeys[0].toUpperCase()} and {homeKeys[1].toUpperCase()}, and come back there after every reach.
            </li>
          )}
          <li>
            {settings.restartWordOnError
              ? 'A wrong key stops you: retype the word from its start.'
              : 'A wrong key stops you until you type the right one.'}
          </li>
          <li>Keep your eyes on the text. The board is a hint, and it fades as you learn.</li>
          <li>Free practice and tests are in the Typing tab.</li>
        </ul>
        <p className="text-zinc-400">
          More any time under ? (
          <a
            href={ABOUT_PATH + location.search}
            className="text-zinc-200 underline hover:text-zinc-100"
            onClick={(e) => {
              // a modified click opens a new tab as usual; a plain one stays in the app
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onAbout();
            }}
          >
            How it works
          </a>
          ).
        </p>
        <p>Already touch type? The other keys can all open right after the home row.</p>
        <div className="flex flex-wrap justify-end gap-3 pt-1">
          <button type="button" className="rounded border border-zinc-700 px-3 py-1 text-zinc-200 hover:border-zinc-500" onClick={() => onOpenAll()}>
            I already touch type
          </button>
          <button
            ref={gotIt}
            type="button"
            className="shrink-0 rounded border border-amber-400/60 px-3 py-1 text-zinc-100 hover:bg-amber-400/10"
            onClick={() => onClose()}
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
