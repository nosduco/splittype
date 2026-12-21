import { useEffect, useState } from 'react';
import { CATALOG_DOWN, type Catalog } from '../board/catalog';
import { searchBoards } from '../board/qmk';

export const LOADING_BOARDS = 'Loading boards...';
export const NO_MATCH = 'No board by that name. Try part of the name, or pick a shape below.';

/** A search box over QMK's catalog. The list loads when the box appears; results follow the text. */
export function BoardSearch({ catalog, initialQuery = '', onPick }: { catalog: Catalog; initialQuery?: string; onPick(path: string): void }) {
  const [query, setQuery] = useState(initialQuery);
  const [list, setList] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    catalog.list().then(
      (l) => live && setList(l),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [catalog]);

  const found = list ? searchBoards(list, query) : [];

  return (
    <div className="space-y-2">
      <input
        type="text"
        aria-label="Find your board"
        placeholder="lily58, corne, sofle..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-100"
      />
      {failed ? (
        <p className="text-sm text-rose-400">{CATALOG_DOWN}</p>
      ) : !list ? (
        <p className="text-xs text-zinc-500">{LOADING_BOARDS}</p>
      ) : query.trim() && !found.length ? (
        <p className="text-sm text-zinc-400">{NO_MATCH}</p>
      ) : (
        found.length > 0 && (
          <ul className="space-y-1">
            {found.map((path) => (
              <li key={path}>
                <button
                  type="button"
                  data-board-path={path}
                  onClick={() => onPick(path)}
                  className="font-mono text-sm text-zinc-300 hover:text-amber-300"
                >
                  {path}
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
