import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import defJson from '../board/data/lotus58-definition.json';
import snapshotJson from '../board/data/keymap-snapshot.json';
import type { Board, KeymapData } from '../board/keymap';
import { buildBoard } from '../board/profile';
import type { VialDefinition } from '../board/kle';
import { connectBoard, reconnectBoard, webHidAvailable } from '../board/webhid';
import type { Repo } from '../db/repo';

export const DEFINITION = defJson as unknown as VialDefinition;
export const SNAPSHOT = snapshotJson as KeymapData;

export type KeymapSource = 'device' | 'cached' | 'snapshot';

export interface KeymapContextValue {
  board: Board;
  source: KeymapSource;
  readAt: number | null;
  /** Bumps only when the keymap content changes; practice screens are keyed on it. */
  version: number;
  error: string | null;
  hidAvailable: boolean;
  setKeymap(data: KeymapData, source: 'device'): void;
  connect(): Promise<void>;
}

export interface HidAccess {
  available: boolean;
  connect(): Promise<KeymapData>;
  reconnect(): Promise<KeymapData | null>;
}

const BROWSER_HID: HidAccess = {
  get available() {
    return webHidAvailable();
  },
  connect: connectBoard,
  reconnect: reconnectBoard,
};

export const sameKeymap = (a: KeymapData, b: KeymapData) =>
  a.rows === b.rows && a.cols === b.cols && a.layoutOptions === b.layoutOptions && JSON.stringify(a.layers) === JSON.stringify(b.layers);

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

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

interface State {
  data: KeymapData;
  source: KeymapSource;
  readAt: number | null;
  version: number;
  error: string | null;
}

export function KeymapProvider({ repo, hid = BROWSER_HID, children }: { repo: Repo; hid?: HidAccess; children: ReactNode }) {
  const [state, setState] = useState<State>({ data: SNAPSHOT, source: 'snapshot', readAt: null, version: 0, error: null });
  const fromDevice = useRef(false);

  const apply = (data: KeymapData, source: KeymapSource, readAt: number | null) =>
    setState((s) => {
      const same = sameKeymap(s.data, data);
      return { data: same ? s.data : data, source, readAt, version: same ? s.version : s.version + 1, error: null };
    });

  const saveDevice = (data: KeymapData) => {
    fromDevice.current = true;
    const readAt = Date.now();
    apply(data, 'device', readAt);
    void repo.setKv('keymap', { data, source: 'device', readAt } satisfies CachedKeymap);
  };

  useEffect(() => {
    let live = true;
    void repo.getKv<CachedKeymap>('keymap').then((cached) => {
      if (live && cached && !fromDevice.current) apply(cached.data, 'cached', cached.readAt);
    });
    if (hid.available) {
      hid
        .reconnect()
        .then((data) => {
          if (live && data) saveDevice(data);
        })
        .catch(() => undefined); // a silent background read; the cached keymap stays
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, hid]);

  const board = useMemo(() => buildBoard(state.data, DEFINITION), [state.data]);

  const value = useMemo<KeymapContextValue>(
    () => ({
      board,
      source: state.source,
      readAt: state.readAt,
      version: state.version,
      error: state.error,
      hidAvailable: hid.available,
      setKeymap: (data) => saveDevice(data),
      async connect() {
        try {
          saveDevice(await hid.connect());
        } catch (err) {
          setState((s) => ({ ...s, error: message(err) }));
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, state, hid],
  );

  return <KeymapContext.Provider value={value}>{children}</KeymapContext.Provider>;
}
