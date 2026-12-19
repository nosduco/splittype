import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import defJson from '../board/data/lotus58-definition.json';
import snapshotJson from '../board/data/keymap-snapshot.json';
import type { Board, KeymapData } from '../board/keymap';
import { boardFromProfile, lotusProfile, withKeymap, type BoardProfile } from '../board/profile';
import { qmkCatalog, type Catalog } from '../board/catalog';
import { loadProfile, saveProfile as saveProfileTo } from '../board/profileStore';
import { standardKeyboard } from '../board/standard';
import type { VialDefinition } from '../board/kle';
import { CatalogError } from '../board/catalog';
import { layoutMismatch } from '../setup/recorder';
import { matchVia, refreshViaBoard, VIA_CATALOG_DOWN, viaReadMatches, type ViaDevice, type ViaMatch } from '../board/via';
import { connectAnyBoard, osLayoutTrusted, profileFromVial, reconnectProfileBoard, type ConnectResult, type VialRead } from '../board/vial';
import { webHidAvailable } from '../board/webhid';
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
  /** Reads any VIA or Vial board the person picks. A new board opens setup at the fingers step. */
  connect(): Promise<void>;
  /** A board read by connect, waiting for the person to confirm its fingers. Not saved yet. */
  pendingSetup: BoardProfile | null;
  closeSetup(): void;
  saveProfile(p: BoardProfile): Promise<void>;
  /** Skips setup: saves the standard keyboard. */
  skipSetup(): Promise<void>;
  /** QMK's catalog, one instance so setup screens share its cache. */
  catalog: Catalog;
  /** A VIA board picked in Chrome, waiting for setup to find its catalog entry. */
  pendingVia: PendingVia | null;
  closeVia(): void;
  /** Whether the computer's keyboard layout is US, as far as the browser can tell. */
  osLayoutTrusted(): Promise<boolean>;
}

/** A connected VIA board and what the catalog said about its USB id. */
export interface PendingVia {
  device: ViaDevice;
  trusted: boolean;
  match: ViaMatch;
}

export interface HidAccess {
  available: boolean;
  connect(): Promise<ConnectResult>;
  /** The profile's own board, if already granted; null otherwise. */
  reconnect(p: BoardProfile): Promise<VialRead | null>;
  /** The keymap of the profile's own VIA board, if already granted; null otherwise. */
  refreshVia(p: BoardProfile): Promise<KeymapData | null>;
  layoutTrusted(): Promise<boolean>;
}

/** The browser's WebHID. `forceVia` (dev only) treats any board as VIA. */
export function browserHid(opts: { forceVia?: boolean } = {}): HidAccess {
  return {
    get available() {
      return webHidAvailable();
    },
    connect: () => connectAnyBoard(opts),
    reconnect: reconnectProfileBoard,
    refreshVia: refreshViaBoard,
    layoutTrusted: osLayoutTrusted,
  };
}

/** Module-level so the provider's effects see the same instance on every render. */
const BROWSER_HID = browserHid();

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
  pendingSetup: BoardProfile | null;
  pendingVia: PendingVia | null;
}

/** Until a board is saved the app still needs a board model: the bundled Lotus. */
const FALLBACK = lotusProfile(SNAPSHOT, DEFINITION);
const content = (p: BoardProfile | null) => JSON.stringify(p ? [p.keys, p.encoders, p.layoutTrusted] : null);
const sameBoard = (a: BoardProfile | null, b: BoardProfile | null) => content(a ?? FALLBACK) === content(b ?? FALLBACK);

/** Module-level so the provider's effects see the same instance on every render. */
const QMK_CATALOG = qmkCatalog();

export function KeymapProvider({
  repo,
  hid = BROWSER_HID,
  catalog = QMK_CATALOG,
  children,
}: {
  repo: Repo;
  hid?: HidAccess;
  catalog?: Catalog;
  children: ReactNode;
}) {
  const [state, setState] = useState<State>({
    profile: null,
    loaded: false,
    source: 'snapshot',
    readAt: null,
    version: 0,
    error: null,
    pendingSetup: null,
    pendingVia: null,
  });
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

  /** A read of the profile's own board: applied and saved without asking. */
  const saveRead = (read: VialRead, next: BoardProfile) => {
    const readAt = Date.now();
    void saveProfileTo(repo, next);
    if (next.source === 'lotus') void repo.setKv('keymap', { data: read.keymap, source: 'device', readAt } satisfies CachedKeymap);
    setProfile(next, { source: 'device', readAt, error: null });
  };

  useEffect(() => {
    let live = true;
    void (async () => {
      const [profile, cached] = await Promise.all([loadProfile(repo, SNAPSHOT, DEFINITION), repo.getKv<CachedKeymap>('keymap')]);
      if (!live) return;
      if (profile) setProfile(profile, cached ? { source: 'cached', readAt: cached.readAt } : {});
      else setState((s) => ({ ...s, loaded: true }));
      // only the saved profile's own board is read, so the read applies to it
      if (!hid.available || !profile) return;
      if (profile.source === 'via') {
        const keymap = await hid.refreshVia(profile).catch(() => null); // silent, like the Vial read
        const prev = current.current;
        if (!live || !keymap || prev?.source !== 'via') return;
        const next = withKeymap(prev, keymap);
        // a board reflashed to another matrix reads scrambled: keep the saved keymap
        if (viaReadMatches(next)) {
          void saveProfileTo(repo, next);
          setProfile(next, { source: 'device', readAt: Date.now(), error: null });
        }
        return;
      }
      if (!profile.vial) return;
      const read = await hid.reconnect(profile).catch(() => null); // a silent background read; the saved board stays
      const prev = current.current;
      if (live && read && prev) saveRead(read, profileFromVial(read, prev, prev.layoutTrusted));
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, hid]);

  // Browsers without a layout API (Firefox, Safari) cannot say the computer's layout is not US, and
  // a guessed or skipped board had no presses to tell: the first letter that types another letter does.
  const trusted = state.profile?.layoutTrusted ?? false;
  useEffect(() => {
    if (!trusted) return;
    const down = (e: KeyboardEvent) => {
      const prev = current.current;
      if (!prev?.layoutTrusted || !layoutMismatch(e.code, e.key)) return;
      const next = { ...prev, layoutTrusted: false };
      void saveProfileTo(repo, next);
      setProfile(next);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trusted, repo]);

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
      catalog,
      pendingSetup: state.pendingSetup,
      closeSetup: () => setState((s) => ({ ...s, pendingSetup: null })),
      async connect() {
        try {
          const result = await hid.connect();
          if (result.kind === 'via') {
            const { device } = result;
            const own = current.current;
            // the profile's own VIA board refreshes in place, without the catalog
            if (own?.via && own.via.vendorId === device.vendorId && own.via.productId === device.productId) {
              const next = withKeymap(own, await device.readKeymap(own.via.rows, own.via.cols));
              if (viaReadMatches(next)) {
                void saveProfileTo(repo, next);
                setProfile(next, { source: 'device', readAt: Date.now(), error: null });
                return;
              }
            }
            const trusted = await hid.layoutTrusted();
            const match = await matchVia(result.device, catalog);
            setState((s) => ({ ...s, pendingVia: { device: result.device, trusted, match }, pendingSetup: null, error: null }));
            return;
          }
          const { read } = result;
          const trusted = await hid.layoutTrusted();
          const prev = current.current;
          const next = profileFromVial(read, prev, trusted);
          // the profile's own board refreshes in place; any other board is confirmed first
          if (prev && next.id === prev.id) saveRead(read, next);
          else setState((s) => ({ ...s, pendingSetup: next, pendingVia: null, error: null }));
        } catch (err) {
          setState((s) => ({ ...s, error: err instanceof CatalogError ? VIA_CATALOG_DOWN : message(err) }));
        }
      },
      pendingVia: state.pendingVia,
      closeVia: () => setState((s) => ({ ...s, pendingVia: null })),
      osLayoutTrusted: () => hid.layoutTrusted(),
      async saveProfile(p) {
        setProfile(p, { pendingSetup: null, pendingVia: null, error: null });
        await saveProfileTo(repo, p);
      },
      async skipSetup() {
        const p = standardKeyboard(await hid.layoutTrusted());
        setProfile(p, { pendingSetup: null, pendingVia: null, error: null });
        await saveProfileTo(repo, p);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, state, hid, catalog],
  );

  return <KeymapContext.Provider value={value}>{children}</KeymapContext.Provider>;
}
