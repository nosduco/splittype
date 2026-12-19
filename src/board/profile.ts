import { posInfo, type KeyPos } from './geometry';
import { decodeKeycode } from './keycodes';
import { parseKle, type Encoder, type VialDefinition } from './kle';
import { computeShiftChecks, type Board, type BoardKey, type KeymapData } from './keymap';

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
    shiftChecks: computeShiftChecks(keys),
  };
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
