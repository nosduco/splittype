import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import defJson from '../board/data/lotus58-definition.json';
import snapshotJson from '../board/data/keymap-snapshot.json';
import type { Board, KeymapData } from '../board/keymap';
import { boardFromProfile, lotusProfile, withKeymap, type BoardProfile } from '../board/profile';
import { loadProfile, saveProfile as saveProfileTo } from '../board/profileStore';
import type { VialDefinition } from '../board/kle';
import { connectBoard, reconnectBoard, webHidAvailable } from '../board/webhid';
import type { Repo } from '../db/repo';

export const DEFINITION = defJson as unknown as VialDefinition;
export const SNAPSHOT = snapshotJson as KeymapData;

export type KeymapSource = 'device' | 'cached' | 'snapshot';

export interface KeymapContextValue {
  board: Board;
  /** The saved board; null until set up (or while loading). */
  profile: BoardProfile | null;
  loaded: boolean;
  /** Loaded, and no board saved yet: show setup instead of practice. */
  needsSetup: boolean;
  source: KeymapSource;
  readAt: number | null;
  /** Bumps only when the board content changes; practice screens are keyed on it. */
  version: number;
  error: string | null;
  hidAvailable: boolean;
  setKeymap(data: KeymapData, source: 'device'): void;
  connect(): Promise<void>;
  saveProfile(p: BoardProfile): Promise<void>;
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
  profile: BoardProfile | null;
  loaded: boolean;
  source: KeymapSource;
  readAt: number | null;
  version: number;
  error: string | null;
}

/** Until a board is saved the app still needs a board model: the bundled Lotus. */
const FALLBACK = lotusProfile(SNAPSHOT, DEFINITION);
const content = (p: BoardProfile | null) => JSON.stringify(p ? [p.keys, p.encoders, p.layoutTrusted] : null);
const sameBoard = (a: BoardProfile | null, b: BoardProfile | null) => content(a ?? FALLBACK) === content(b ?? FALLBACK);

/** A keymap read from the board, applied to the saved profile. */
function applyKeymap(p: BoardProfile | null, data: KeymapData): BoardProfile {
  if (!p || p.source === 'lotus') {
    // the Lotus profile is rebuilt whole, so a layout-option change moves its keys as before
    const fresh = lotusProfile(data, DEFINITION);
    return p ? { ...fresh, id: p.id, name: p.name, layoutTrusted: p.layoutTrusted, vial: { ...fresh.vial!, uid: p.vial?.uid ?? null } } : fresh;
  }
  return withKeymap(p, data);
}

export function KeymapProvider({ repo, hid = BROWSER_HID, children }: { repo: Repo; hid?: HidAccess; children: ReactNode }) {
  const [state, setState] = useState<State>({ profile: null, loaded: false, source: 'snapshot', readAt: null, version: 0, error: null });
  const current = useRef<BoardProfile | null>(null);

  const setProfile = (next: BoardProfile, patch: Partial<State> = {}) => {
    current.current = next;
    setState((s) => ({
      ...s,
      ...patch,
      profile: next,
      loaded: true,
      version: sameBoard(s.profile, next) ? s.version : s.version + 1,
    }));
  };

  const saveDevice = (data: KeymapData) => {
    const readAt = Date.now();
    const next = applyKeymap(current.current, data);
    void saveProfileTo(repo, next);
    void repo.setKv('keymap', { data, source: 'device', readAt } satisfies CachedKeymap);
    setProfile(next, { source: 'device', readAt, error: null });
  };

  useEffect(() => {
    let live = true;
    void (async () => {
      const [profile, cached] = await Promise.all([loadProfile(repo, SNAPSHOT, DEFINITION), repo.getKv<CachedKeymap>('keymap')]);
      if (!live) return;
      if (profile) setProfile(profile, cached ? { source: 'cached', readAt: cached.readAt } : {});
      else setState((s) => ({ ...s, loaded: true }));
      // the board is read after the saved profile is known, so the read applies to it
      if (!hid.available) return;
      const data = await hid.reconnect().catch(() => null); // a silent background read; the saved board stays
      if (live && data) saveDevice(data);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, hid]);

  const board = useMemo(() => boardFromProfile(state.profile ?? FALLBACK), [state.profile]);

  const value = useMemo<KeymapContextValue>(
    () => ({
      board,
      profile: state.profile,
      loaded: state.loaded,
      needsSetup: state.loaded && !state.profile,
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
      async saveProfile(p) {
        setProfile(p);
        await saveProfileTo(repo, p);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, state, hid],
  );

  return <KeymapContext.Provider value={value}>{children}</KeymapContext.Provider>;
}
