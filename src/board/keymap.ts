import { posInfo, type Hand, type KeyPos } from './geometry';
import { codeToHid, hidToChars, SHIFT_HIDS } from './hidcodes';
import { decodeKeycode, MOD_SHIFT, tapHid, type Keycode } from './keycodes';
import { parseKle, type Encoder, type PhysicalKey, type VialDefinition } from './kle';

export interface KeymapData {
  rows: number;
  cols: number;
  /** layer x row x col raw QMK keycodes */
  layers: number[][][];
  layoutOptions: number;
}

export interface BoardKey extends KeyPos {
  phys: PhysicalKey;
  layers: Keycode[];
}

export interface Board {
  keys: BoardKey[];
  byId: Map<string, BoardKey>;
  encoders: Encoder[];
}

export interface Route {
  key: BoardKey;
  /** The hand whose Shift is correct, 'none' when no Shift is needed, 'any' when either works. */
  shift: 'none' | Hand | 'any';
  layerKey: BoardKey | null;
}

export function buildBoard(data: KeymapData, def: VialDefinition): Board {
  const { keys: phys, encoders } = parseKle(def, data.layoutOptions);
  const keys: BoardKey[] = phys.map((p) => {
    const [r, c] = p.id.split(',').map(Number);
    return { ...posInfo(r, c), phys: p, layers: data.layers.map((layer) => decodeKeycode(layer[r][c])) };
  });
  return { keys, byId: new Map(keys.map((k) => [k.id, k])), encoders };
}

function isShiftKey(k: Keycode): boolean {
  if (k.kind === 'basic') return k.mods === 0 && (k.hid === SHIFT_HIDS.L || k.hid === SHIFT_HIDS.R);
  return k.kind === 'modtap' && (k.mods & MOD_SHIFT) !== 0;
}

export function shiftKeys(board: Board): BoardKey[] {
  return board.keys.filter((k) => isShiftKey(k.layers[0]));
}

function correctShift(board: Board, key: BoardKey): Hand | 'any' {
  const opposite: Hand = key.hand === 'L' ? 'R' : 'L';
  return shiftKeys(board).some((k) => k.hand === opposite) ? opposite : 'any';
}

/** What a keycode types: the unshifted char, and the char it types with Shift held. */
function charsOf(k: Keycode): { base: string | null; shifted: string | null } {
  if (k.kind === 'gesc') return { base: null, shifted: '~' };
  const hid = tapHid(k);
  if (hid === null) return { base: null, shifted: null };
  const chars = hidToChars(hid);
  if (!chars) return { base: null, shifted: null };
  if (k.kind === 'basic' && k.mods !== 0) {
    // A basic key with the Shift mod types its shifted char directly; other mods type nothing.
    return k.mods === MOD_SHIFT || k.mods === (MOD_SHIFT | 0x10)
      ? { base: chars.shifted, shifted: chars.shifted }
      : { base: null, shifted: null };
  }
  return chars;
}

export function charOfKey(key: BoardKey): string | null {
  const k = key.layers[0];
  if (k.kind === 'gesc') return null;
  return charsOf(k).base;
}

function layerKeyFor(board: Board, layer: number): BoardKey | null {
  return (
    board.keys.find((k) => {
      const kc = k.layers[0];
      return (kc.kind === 'layer' && kc.op === 'MO' && kc.layer === layer) || (kc.kind === 'layertap' && kc.layer === layer);
    }) ?? null
  );
}

function findOnLayer(board: Board, layer: number, ch: string): { key: BoardKey; shifted: boolean } | null {
  const usable = board.keys.filter((k) => {
    const kc = k.layers[layer];
    return kc && kc.kind !== 'trans' && kc.kind !== 'none';
  });
  const base = usable.find((k) => charsOf(k.layers[layer]).base === ch);
  if (base) return { key: base, shifted: false };
  const shifted = usable.find((k) => charsOf(k.layers[layer]).shifted === ch);
  return shifted ? { key: shifted, shifted: true } : null;
}

export function resolveChar(board: Board, ch: string): Route | null {
  const layerCount = board.keys[0]?.layers.length ?? 0;
  for (let layer = 0; layer < layerCount; layer++) {
    const layerKey = layer === 0 ? null : layerKeyFor(board, layer);
    if (layer > 0 && !layerKey) continue;
    const hit = findOnLayer(board, layer, ch);
    if (hit) return { key: hit.key, shift: hit.shifted ? correctShift(board, hit.key) : 'none', layerKey };
  }
  return null;
}

export function locateStroke(board: Board, code: string, shiftHeld: boolean, prefer?: BoardKey | null): BoardKey | null {
  const hid = codeToHid(code);
  if (hid === null) return null;
  const layerCount = board.keys[0]?.layers.length ?? 0;
  const candidates: BoardKey[] = [];
  for (let layer = 0; layer < layerCount; layer++) {
    for (const key of board.keys) {
      const kc = key.layers[layer];
      const sends = kc.kind === 'gesc' ? (shiftHeld ? 0x35 : 0x29) : tapHid(kc);
      if (sends === hid && !candidates.includes(key)) candidates.push(key);
    }
  }
  if (prefer && candidates.includes(prefer)) return prefer;
  return candidates[0] ?? null;
}
