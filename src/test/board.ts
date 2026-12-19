import type { KeymapContextValue } from '../app/KeymapContext';
import defJson from './fixtures/lotus58-definition.json';
import keymapJson from './fixtures/keymap-2026-12-12.json';
import type { VialDefinition } from '../board/kle';
import type { Board, KeymapData } from '../board/keymap';
import { buildBoard, lotusProfile } from '../board/profile';
import { fixtureCatalog } from './catalog';

export const fixtureDef = defJson as unknown as VialDefinition;
export const fixtureKeymap = keymapJson as KeymapData;
export const testBoard = () => buildBoard(fixtureKeymap, fixtureDef);
export const cloneKeymap = (): KeymapData => structuredClone(fixtureKeymap);

/** A static keymap context for screen tests. */
export const keymapValue = (board: Board = testBoard()): KeymapContextValue => ({
  board,
  profile: lotusProfile(fixtureKeymap, fixtureDef),
  loaded: true,
  needsSetup: false,
  saveProfile: async () => {},
  skipSetup: async () => {},
  catalog: fixtureCatalog(),
  pendingVia: null,
  closeVia: () => {},
  osLayoutTrusted: async () => true,
  source: 'snapshot',
  readAt: null,
  version: 0,
  error: null,
  hidAvailable: false,
  pendingSetup: null,
  closeSetup: () => {},
  connect: async () => {},
});
