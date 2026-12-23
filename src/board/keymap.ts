import type { Hand, KeyPos } from './geometry';
import { codeToHid, hidToChars, SHIFT_HIDS } from './hidcodes';
import { MOD_SHIFT, tapHid, type Keycode } from './keycodes';
import type { Encoder, PhysicalKey } from './kle';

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
  /** False when setup found a non-US OS keyboard layout: keys cannot be located, so no technique claims. */
  layoutTrusted: boolean;
  /** Punctuation this computer types from other keys than a US layout: no hint can say where. */
  off: ReadonlySet<string>;
  /** Same-hand Shift can only be judged when each hand's Shift sends its own side's code. */
  shiftChecks: boolean;
}

export interface Route {
  /** The character this types; null when setup only points at a key. */
  ch: string | null;
  /** The layer it is on, 0 for the base layer. */
  layer: number;
  key: BoardKey;
  /** The hand whose Shift is correct, 'none' when no Shift is needed, 'any' when either works. */
  shift: 'none' | Hand | 'any';
  layerKey: BoardKey | null;
}


function isShiftKey(k: Keycode): boolean {
  if (k.kind === 'basic') return k.mods === 0 && (k.hid === SHIFT_HIDS.L || k.hid === SHIFT_HIDS.R);
  return k.kind === 'modtap' && (k.mods & MOD_SHIFT) !== 0;
}

export function shiftKeys(board: Board): BoardKey[] {
  return board.keys.filter((k) => isShiftKey(k.layers[0]));
}

function shiftSideOf(k: Keycode): Hand | null {
  if (k.kind === 'basic' && k.mods === 0) return k.hid === SHIFT_HIDS.L ? 'L' : k.hid === SHIFT_HIDS.R ? 'R' : null;
  if (k.kind === 'modtap' && (k.mods & MOD_SHIFT) !== 0) return (k.mods & 0x10) !== 0 ? 'R' : 'L';
  return null;
}

/**
 * True only when each hand has a non-thumb Shift key and every Shift key sends its own hand's side.
 * Otherwise the Shift side the browser reports says nothing about which hand pressed it.
 */
export function computeShiftChecks(keys: BoardKey[]): boolean {
  const shifts = keys.flatMap((k) => {
    const side = shiftSideOf(k.layers[0]);
    return side ? [{ key: k, side }] : [];
  });
  const has = (hand: Hand) => shifts.some((s) => s.key.hand === hand && s.key.finger !== 'thumb');
  return has('L') && has('R') && shifts.every((s) => s.side === s.key.hand);
}

function correctShift(board: Board, key: BoardKey): Hand | 'any' {
  if (!board.shiftChecks) return 'any';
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

/** The char a keycode types on its own. */
export function charOfKeycode(k: Keycode): string | null {
  return k.kind === 'gesc' ? null : charsOf(k).base;
}

export const charOfKey = (key: BoardKey): string | null => charOfKeycode(key.layers[0]);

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
  if (board.off.has(ch)) return null;
  const layerCount = board.keys[0]?.layers.length ?? 0;
  for (let layer = 0; layer < layerCount; layer++) {
    const layerKey = layer === 0 ? null : layerKeyFor(board, layer);
    if (layer > 0 && !layerKey) continue;
    const hit = findOnLayer(board, layer, ch);
    if (hit) return { ch, layer, key: hit.key, shift: hit.shifted ? correctShift(board, hit.key) : 'none', layerKey };
  }
  return null;
}

/**
 * The key a wrong stroke landed on, for technique labels: the expected key when it sends this code,
 * else the only candidate (or several that agree on hand, finger and row). Null when candidates
 * disagree, so no label is claimed.
 */
export function spatialKey(board: Board, code: string, shiftHeld: boolean, expected: BoardKey | null): BoardKey | null {
  const candidates = strokeCandidates(board, code, shiftHeld);
  if (expected && candidates.includes(expected)) return expected;
  const [first] = candidates;
  if (!first) return null;
  return candidates.every((c) => c.hand === first.hand && c.finger === first.finger && c.row === first.row) ? first : null;
}

function strokeCandidates(board: Board, code: string, shiftHeld: boolean): BoardKey[] {
  const hid = codeToHid(code);
  if (hid === null) return [];
  const layerCount = board.keys[0]?.layers.length ?? 0;
  const candidates: BoardKey[] = [];
  for (let layer = 0; layer < layerCount; layer++) {
    for (const key of board.keys) {
      const kc = key.layers[layer];
      if (!kc) continue;
      const sends = kc.kind === 'gesc' ? (shiftHeld ? 0x35 : 0x29) : tapHid(kc);
      if (sends === hid && !candidates.includes(key)) candidates.push(key);
    }
  }
  return candidates;
}

export function locateStroke(board: Board, code: string, shiftHeld: boolean, prefer?: BoardKey | null): BoardKey | null {
  const candidates = strokeCandidates(board, code, shiftHeld);
  if (prefer && candidates.includes(prefer)) return prefer;
  return candidates[0] ?? null;
}
