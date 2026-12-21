import { useEffect, useRef, useState } from 'react';
import type { Catalog } from '../board/catalog';
import type { KeymapData } from '../board/keymap';
import type { BoardProfile } from '../board/profile';
import { BAD_LAYOUT, defaultLayout, QmkError, type QmkBoard } from '../board/qmk';
import { readVia, VIA_CATALOG_DOWN, type ViaMatch } from '../board/via';
import type { PendingVia } from '../app/KeymapContext';
import { BoardSearch } from './BoardSearch';
import { TO_SHAPES } from './StartStep';

export const VIA_CHOOSE = 'Which one is yours?';
export const VIA_SEARCH = 'Find your board in the list and splittype reads its keys.';
export const VIA_MISMATCH = 'The keys read from your board do not match this layout.';
export const VIA_READING = 'Reading your board...';
export const PRESS_INSTEAD = 'Press the keys instead';

/** A catalog board and the layout drawn from it. */
export interface Picked {
  board: QmkBoard;
  layout: string;
}

/** A VIA board read on a catalog layout, ready for the fingers step. */
export interface ViaReady extends Picked {
  keymap: KeymapData;
  profile: BoardProfile;
}

type View =
  | { kind: 'choose'; candidates: string[] }
  | { kind: 'search'; query: string }
  | { kind: 'reading' }
  | { kind: 'mismatch'; picked: Picked }
  | { kind: 'error'; message: string };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Finds a VIA board's catalog entry (picked from its USB id matches, or searched by name), then
 * reads its keymap. Every view keeps a way out to the shapes.
 */
export function ViaStep({
  via,
  match,
  catalog,
  onReady,
  onPress,
  onShapes,
}: {
  via: PendingVia;
  /** Where to start: usually the connect's own match, or a search after "Wrong board?". */
  match: ViaMatch;
  catalog: Catalog;
  onReady(r: ViaReady): void;
  /** Press the keys on this picture instead of trusting the read. */
  onPress(p: Picked): void;
  onShapes(): void;
}) {
  const [view, setView] = useState<View>(match.kind === 'board' ? { kind: 'reading' } : match);
  const live = useRef(true);
  const started = useRef(false);

  const read = (board: QmkBoard) => {
    setView({ kind: 'reading' });
    const layout = defaultLayout(board);
    readVia(via.device, board, layout, via.trusted).then(
      (r) => {
        if (!live.current) return;
        if (r.kind === 'ready') onReady({ board, layout, keymap: r.keymap, profile: r.profile });
        else setView({ kind: 'mismatch', picked: { board, layout } });
      },
      (err: unknown) => live.current && setView({ kind: 'error', message: message(err) }),
    );
  };

  const pick = (path: string) => {
    setView({ kind: 'reading' });
    catalog.board(path).then(read, (err: unknown) => live.current && setView({ kind: 'error', message: err instanceof QmkError ? BAD_LAYOUT : VIA_CATALOG_DOWN }));
  };

  useEffect(() => {
    live.current = true;
    // StrictMode runs this twice; the board is read once
    if (match.kind === 'board' && !started.current) {
      started.current = true;
      read(match.board);
    }
    return () => {
      live.current = false;
    };
    // the read runs once, for the match this step was opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const button = 'rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:border-zinc-500';
  return (
    <section className="space-y-4">
      {view.kind === 'choose' && (
        <div className="space-y-2">
          <p className="text-zinc-200">{VIA_CHOOSE}</p>
          <ul className="space-y-1">
            {view.candidates.map((path) => (
              <li key={path}>
                <button type="button" data-board-path={path} onClick={() => pick(path)} className="font-mono text-sm text-zinc-300 hover:text-amber-300">
                  {path}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {view.kind === 'search' && (
        <div className="space-y-2">
          <p className="text-zinc-200">{VIA_SEARCH}</p>
          <BoardSearch catalog={catalog} initialQuery={view.query} onPick={pick} />
        </div>
      )}
      {view.kind === 'reading' && <p className="text-zinc-400">{VIA_READING}</p>}
      {view.kind === 'mismatch' && (
        <div className="space-y-2">
          <p className="text-amber-300">{VIA_MISMATCH}</p>
          <div className="flex gap-3">
            <button type="button" className={button} onClick={() => setView({ kind: 'search', query: via.device.productName })}>
              Pick a different board
            </button>
            <button type="button" className={button} onClick={() => onPress(view.picked)}>
              {PRESS_INSTEAD}
            </button>
          </div>
        </div>
      )}
      {view.kind === 'error' && <p className="text-sm text-rose-400">{view.message}</p>}
      <button type="button" onClick={onShapes} className="text-sm text-zinc-400 hover:text-zinc-200">
        {TO_SHAPES}
      </button>
    </section>
  );
}
