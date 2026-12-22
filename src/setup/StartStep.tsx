import type { Catalog } from '../board/catalog';
import { BoardSearch } from './BoardSearch';

export const CONNECT_HINT = 'For Vial and VIA boards. Chrome lists your keyboards: pick yours.';
export const NO_WEBHID = 'Reading your board automatically needs Chrome or Edge. You can still find it below.';
export const ON_A_PHONE = 'You need your keyboard for this: open splittype.app on the computer it is plugged into.';
export const TO_SHAPES = 'Not listed? Pick a shape instead.';
export const SKIP = 'Skip: use a standard keyboard';

/** A phone or tablet, where the keyboard being learned is most likely not plugged in. */
const touchOnly = () => typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;

/** The first setup screen: the quickest way to an accurate board first, fallbacks below it. */
export function StartStep({
  catalog,
  onConnect,
  connectError,
  onPick,
  pickError,
  onShapes,
  onSkip,
}: {
  catalog: Catalog;
  /** Absent when the browser cannot read boards (no WebHID). */
  onConnect?(): void;
  connectError?: string | null;
  onPick(path: string): void;
  pickError: string | null;
  onShapes(): void;
  onSkip?(): void;
}) {
  return (
    <section className="space-y-5">
      {onConnect ? (
        <div className="space-y-2">
          <button
            type="button"
            onClick={onConnect}
            className="w-full rounded border border-amber-400/60 px-4 py-2 text-zinc-100 hover:border-amber-300 hover:bg-amber-400/10"
          >
            Connect your board
          </button>
          <p className="text-xs text-dim">{CONNECT_HINT}</p>
          {connectError && <p className="text-sm text-rose-400">{connectError}</p>}
        </div>
      ) : (
        <p className="text-sm text-zinc-400">{touchOnly() ? ON_A_PHONE : NO_WEBHID}</p>
      )}
      <div className="space-y-2">
        <span className="text-sm text-zinc-300">Or find it:</span>
        <BoardSearch catalog={catalog} onPick={onPick} />
        {pickError && <p className="text-sm text-rose-400">{pickError}</p>}
      </div>
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-zinc-800 pt-4 text-sm">
        <button type="button" onClick={onShapes} className="text-zinc-400 hover:text-zinc-200">
          {TO_SHAPES}
        </button>
        {onSkip && (
          <button type="button" onClick={onSkip} className="text-zinc-400 hover:text-zinc-200">
            {SKIP}
          </button>
        )}
      </div>
    </section>
  );
}
