import defJson from './fixtures/lotus58-definition.json';
import keymapJson from './fixtures/keymap-2026-12-12.json';
import type { VialDefinition } from '../board/kle';
import { buildBoard, type KeymapData } from '../board/keymap';

export const fixtureDef = defJson as unknown as VialDefinition;
export const fixtureKeymap = keymapJson as KeymapData;
export const testBoard = () => buildBoard(fixtureKeymap, fixtureDef);
export const cloneKeymap = (): KeymapData => structuredClone(fixtureKeymap);
