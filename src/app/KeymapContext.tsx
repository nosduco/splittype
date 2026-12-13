import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import defJson from '../board/data/lotus58-definition.json';
import snapshotJson from '../board/data/keymap-snapshot.json';
import { buildBoard, type Board, type KeymapData } from '../board/keymap';
import type { VialDefinition } from '../board/kle';
import type { Repo } from '../db/repo';

export const DEFINITION = defJson as unknown as VialDefinition;
export const SNAPSHOT = snapshotJson as KeymapData;

export type KeymapSource = 'device' | 'cached' | 'snapshot';

export interface KeymapContextValue {
  board: Board;
  source: KeymapSource;
  readAt: number | null;
  setKeymap(data: KeymapData, source: 'device'): void;
}

export interface CachedKeymap {
  data: KeymapData;
  source: 'device' | 'snapshot';
  readAt: number;
}

export const KeymapContext = createContext<KeymapContextValue | null>(null);

export function useKeymap(): KeymapContextValue {
  const v = useContext(KeymapContext);
  if (!v) throw new Error('KeymapContext missing');
  return v;
}

export function KeymapProvider({ repo, children }: { repo: Repo; children: ReactNode }) {
  const [state, setState] = useState<{ data: KeymapData; source: KeymapSource; readAt: number | null }>({
    data: SNAPSHOT,
    source: 'snapshot',
    readAt: null,
  });

  useEffect(() => {
    void repo.getKv<CachedKeymap>('keymap').then((cached) => {
      if (cached) setState({ data: cached.data, source: 'cached', readAt: cached.readAt });
    });
  }, [repo]);

  const value = useMemo<KeymapContextValue>(
    () => ({
      board: buildBoard(state.data, DEFINITION),
      source: state.source,
      readAt: state.readAt,
      setKeymap(data, source) {
        const readAt = Date.now();
        setState({ data, source, readAt });
        void repo.setKv('keymap', { data, source, readAt } satisfies CachedKeymap);
      },
    }),
    [state, repo],
  );

  return <KeymapContext.Provider value={value}>{children}</KeymapContext.Provider>;
}
