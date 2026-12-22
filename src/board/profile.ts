import { posInfo, type Hand, type KeyPos, type RowName } from './geometry';
import { decodeKeycode } from './keycodes';
import { offMarks } from './oslayout';
import { parseKle, type Encoder, type VialDefinition } from './kle';
import { charOfKeycode, computeShiftChecks, type Board, type BoardKey, type KeymapData } from './keymap';

export type ShapeKind = 'row-split' | 'columns-number' | 'columns' | 'thumb-cluster';

export interface ShapeParams {
  kind: ShapeKind;
  columns: 5 | 6 | 7;
  numberRow: boolean;
  extraBottomRow: boolean;
  thumbs: number;
}

export interface ProfileKey extends Omit<KeyPos, 'matrixRow' | 'matrixCol'> {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
  /** Raw QMK keycode per layer. 0 = types nothing. Keys set up by hand have the base layer only. */
  layers: number[];
}

export interface VialInfo {
  vendorId: number;
  productId: number;
  uid: string | null;
  definition: VialDefinition;
  layoutOptions: number;
}

/** Where a board found in QMK's catalog came from, so setup can find it again. */
export interface CatalogInfo {
  path: string;
  layout: string;
}

/** A VIA board: its layout from QMK's catalog, its keymap read from the board with these sizes. */
export interface ViaInfo extends CatalogInfo {
  vendorId: number;
  productId: number;
  rows: number;
  cols: number;
}

/** Everything the app knows about the user's board. The single source of the `Board`. */
export interface BoardProfile {
  id: string;
  name: string;
  source: 'manual' | 'vial' | 'lotus' | 'via';
  keys: ProfileKey[];
  encoders: Encoder[];
  /** False when setup found a non-US OS keyboard layout. */
  layoutTrusted: boolean;
  /** US characters whose keys were seen typing something else on this computer. */
  offChars?: string[];
  vial?: VialInfo;
  via?: ViaInfo;
  catalog?: CatalogInfo;
  shape?: ShapeParams;
}

export const LOTUS_VENDOR = 0xfeed;
export const LOTUS_PRODUCT = 0x23b0;

export function boardFromProfile(p: BoardProfile): Board {
  const keys: BoardKey[] = p.keys.map((k) => ({
    id: k.id,
    hand: k.hand,
    row: k.row,
    col: k.col,
    finger: k.finger,
    inner: k.inner,
    phys: { id: k.id, cx: k.cx, cy: k.cy, w: k.w, h: k.h, rotation: k.rotation },
    // a key set up by hand may have no keycode yet
    layers: k.layers.length ? k.layers.map(decodeKeycode) : [decodeKeycode(0)],
  }));
  return {
    keys,
    byId: new Map(keys.map((k) => [k.id, k])),
    encoders: p.encoders,
    layoutTrusted: p.layoutTrusted,
    off: new Set(offMarks(p)),
    shiftChecks: computeShiftChecks(keys),
  };
}

const ROW_ORDER: RowName[] = ['number', 'top', 'home', 'bottom', 'extra'];
const LETTER_ROWS: RowName[] = ['top', 'home', 'bottom'];
/** Letters that must land on the letter rows before the rows are renamed: a few are moved around on many boards. */
const MIN_LETTERS_GAINED = 5;

/**
 * Row names checked against the letters read from the board. The drawing alone can put them one row
 * off, when a thumb row looks like a fourth row of letters; the letters say which rows are theirs.
 */
export function rowsFromLetters(keys: ProfileKey[]): ProfileKey[] {
  const isLetter = (k: ProfileKey) => k.layers.length > 0 && /^[a-z]$/.test(charOfKeycode(decodeKeycode(k.layers[0])) ?? '');
  const moved = (row: RowName, by: number): RowName => {
    const at = ROW_ORDER.indexOf(row);
    return at < 0 ? row : (ROW_ORDER[at + by] ?? 'extra');
  };
  /** Letters that land on the letter rows once the hand's rows move by `by`, beyond those there already. */
  const gained = (hand: Hand, by: number) => {
    const rows = keys.filter((k) => k.hand === hand && isLetter(k)).map((k) => k.row);
    const fit = (n: number) => rows.filter((r) => LETTER_ROWS.includes(moved(r, n))).length;
    return fit(by) - fit(0);
  };
  const shiftOf = (hand: Hand) => {
    const other = hand === 'L' ? 'R' : 'L';
    // Colemak and Dvorak leave one hand few letters off the home row: the other hand settles it for both
    return [1, -1].find((by) => gained(hand, by) >= MIN_LETTERS_GAINED || (gained(hand, by) > 0 && gained(other, by) >= MIN_LETTERS_GAINED)) ?? 0;
  };
  const byHand = (hand: Hand) => ({ by: shiftOf(hand), extra: keys.some((k) => k.hand === hand && k.row === 'extra') });
  const shift = { L: byHand('L'), R: byHand('R') };
  return keys.map((k) => {
    const { by, extra } = shift[k.hand];
    if (!by) return k;
    // the row that passed for the bottom letters, with nothing under it, is the thumbs' own
    if (by === 1 && k.row === 'bottom' && !extra) return { ...k, row: 'thumb', finger: 'thumb', inner: false };
    return { ...k, row: moved(k.row, by) };
  });
}

/** The Lotus board from a keymap read and the Lotus definition. */
export function buildBoard(data: KeymapData, def: VialDefinition): Board {
  return boardFromProfile(lotusProfile(data, def));
}

export function lotusProfile(data: KeymapData, def: VialDefinition): BoardProfile {
  const { keys: phys, encoders } = parseKle(def, data.layoutOptions);
  const keys: ProfileKey[] = phys.map((ph) => {
    const [r, c] = ph.id.split(',').map(Number);
    const { hand, row, col, finger, inner } = posInfo(r, c);
    return {
      id: ph.id,
      hand,
      row,
      col,
      finger,
      inner,
      cx: ph.cx,
      cy: ph.cy,
      w: ph.w,
      h: ph.h,
      rotation: ph.rotation,
      layers: data.layers.map((layer) => layer[r][c]),
    };
  });
  return {
    id: 'lotus58',
    name: 'Lotus 58',
    source: 'lotus',
    keys,
    encoders,
    layoutTrusted: true,
    vial: { vendorId: LOTUS_VENDOR, productId: LOTUS_PRODUCT, uid: null, definition: def, layoutOptions: data.layoutOptions },
  };
}

/** A fresh keymap read: keys whose id is a matrix position "r,c" take their layers from it. */
export function withKeymap(p: BoardProfile, data: KeymapData): BoardProfile {
  return {
    ...p,
    keys: p.keys.map((k) => {
      const m = /^(\d+),(\d+)$/.exec(k.id);
      if (!m) return k;
      const [r, c] = [Number(m[1]), Number(m[2])];
      if (r >= data.rows || c >= data.cols) return k;
      const layers = data.layers.map((layer) => layer[r][c]);
      return JSON.stringify(layers) === JSON.stringify(k.layers) ? k : { ...k, layers };
    }),
  };
}
