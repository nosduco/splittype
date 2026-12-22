import { inferKeyPos } from './infer';
import { charOfKey, type KeymapData } from './keymap';
import { rotate, type PhysicalKey } from './kle';
import { boardFromProfile, rowsFromLetters, type BoardProfile, type CatalogInfo, type ProfileKey } from './profile';

/**
 * QMK's public keyboard catalog (keyboards.qmk.fm), turned into the same physical keys a Vial
 * definition gives. Everything here is untrusted input: it is checked before any of it is used.
 */

export const BAD_LAYOUT = "This board's layout could not be read. Pick a shape instead.";

export class QmkError extends Error {
  constructor() {
    super(BAD_LAYOUT);
    this.name = 'QmkError';
  }
}

/** A catalog path such as `crkbd/rev1`. Every real path matched this on 2026-12-18. */
export const CATALOG_PATH = /^[a-z0-9_]+(\/[a-z0-9_]+)*$/;
const MAX_PATH = 100;
export const isCatalogPath = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_PATH && CATALOG_PATH.test(v);

const MAX_MATRIX = 32;
const MAX_KEYS = 200;
/** Key units; no real board comes close. */
const MAX_COORD = 100;
const MIN_SIZE = 0.25;
const MAX_SIZE = 10;
const MAX_NAME = 40;

export interface QmkBoard {
  path: string;
  name: string;
  rows: number;
  cols: number;
  /** Physical keys by QMK layout name. Only layouts that passed every check. */
  layouts: Record<string, PhysicalKey[]>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const own = (o: Record<string, unknown>, k: string) => (Object.hasOwn(o, k) ? o[k] : undefined);
const intIn = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
/** A finite number, `fallback` when absent, null when present but unusable. */
const num = (v: unknown, fallback: number | null = null): number | null =>
  v === undefined ? fallback : typeof v === 'number' && Number.isFinite(v) ? v : null;

/** One layout's keys, or null if any key fails a check: a bad key means the layout cannot be trusted. */
function parseLayout(entries: unknown, rows: number, cols: number): PhysicalKey[] | null {
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_KEYS) return null;
  const seen = new Set<string>();
  const keys: PhysicalKey[] = [];
  for (const e of entries) {
    if (!isObject(e) || !Array.isArray(e.matrix) || e.matrix.length !== 2) return null;
    const [r, c] = e.matrix as unknown[];
    if (!intIn(r, 0, rows - 1) || !intIn(c, 0, cols - 1)) return null;
    const id = `${r},${c}`;
    if (seen.has(id)) return null;
    seen.add(id);
    const x = num(e.x);
    const y = num(e.y);
    const w = num(e.w, 1);
    const h = num(e.h, 1);
    const deg = num(e.r, 0);
    if (x === null || y === null || w === null || h === null || deg === null) return null;
    // QMK: the pivot defaults to the key's own top-left corner
    const rx = num(e.rx, x);
    const ry = num(e.ry, y);
    if (rx === null || ry === null) return null;
    if ([x, y, rx, ry].some((v) => Math.abs(v) > MAX_COORD)) return null;
    if ([w, h].some((v) => v < MIN_SIZE || v > MAX_SIZE) || Math.abs(deg) > 360) return null;
    const [cx, cy] = deg ? rotate(x + w / 2, y + h / 2, rx, ry, deg) : [x + w / 2, y + h / 2];
    keys.push({ id, cx, cy, w, h, rotation: deg });
  }
  return keys;
}

/** One board from a whole `info.json` response. Layouts that fail a check are dropped; none left is an error. */
export function parseQmkInfo(path: string, json: unknown): QmkBoard {
  const keyboards = isObject(json) ? own(json, 'keyboards') : undefined;
  const kb = isObject(keyboards) ? own(keyboards, path) : undefined;
  if (!isObject(kb)) throw new QmkError();
  const size = kb.matrix_size;
  if (!isObject(size) || !intIn(size.rows, 1, MAX_MATRIX) || !intIn(size.cols, 1, MAX_MATRIX)) throw new QmkError();
  const { rows, cols } = size;
  if (!isObject(kb.layouts)) throw new QmkError();
  // no prototype, so a layout named like an Object property is just a name
  const layouts: Record<string, PhysicalKey[]> = Object.create(null);
  for (const [name, layout] of Object.entries(kb.layouts)) {
    if (name.length > MAX_NAME || !isObject(layout)) continue;
    const keys = parseLayout(layout.layout, rows, cols);
    if (keys) layouts[name] = keys;
  }
  if (Object.keys(layouts).length === 0) throw new QmkError();
  const name = typeof kb.keyboard_name === 'string' && kb.keyboard_name.trim() ? kb.keyboard_name.trim() : path;
  return { path, name: name.slice(0, MAX_NAME), rows, cols, layouts };
}

/**
 * The layout to draw first: the one with the most keys, which draws every key a board can have.
 * An ANSI one goes before a bigger ISO one, whose extra keys a US board does not have, unless the
 * board's own name says ISO.
 */
export function defaultLayout(b: QmkBoard): string {
  const all = Object.entries(b.layouts);
  const ansi = /iso/i.test(b.path) ? [] : all.filter(([name]) => /ansi/i.test(name));
  return (ansi.length ? ansi : all).reduce((best, cur) => (cur[1].length > best[1].length ? cur : best))[0];
}

/** Common names people search for, to the catalog path they live under. Our own words, not QMK data. */
export const BOARD_ALIASES: Record<string, string> = {
  corne: 'crkbd',
  ergodox: 'ergodox_ez',
  moonlander: 'zsa/moonlander',
  voyager: 'zsa/voyager',
  lotus: 'tweetydabird/lotus58',
  kyria: 'splitkb/kyria',
  iris: 'keebio/iris',
  sweep: 'ferris/sweep',
  lily: 'lily58',
  sofle: 'sofle',
  q11: 'keychron/q11',
  kinesis: 'kinesis',
};

const ALIAS_BONUS = 10;
const ALIAS_PREFIX_MIN = 3;

/** Catalog paths for a search: one point per query word found in the path, more for a common name. */
export function searchBoards(list: string[], query: string, limit = 8): string[] {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return [];
  const targets = new Set<string>();
  for (const w of words) {
    for (const [name, target] of Object.entries(BOARD_ALIASES)) {
      if (name === w || (w.length >= ALIAS_PREFIX_MIN && name.startsWith(w))) targets.add(target);
    }
  }
  return list
    .map((path) => {
      const p = path.toLowerCase();
      let score = words.filter((w) => p.includes(w)).length;
      for (const t of targets) if (p === t || p.startsWith(`${t}/`)) score += ALIAS_BONUS;
      return { path, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path))
    .slice(0, limit)
    .map((s) => s.path);
}

const USB_ID = /^0x[0-9a-f]{1,4}$/i;
const findId = (o: Record<string, unknown>, id: number) => Object.keys(o).find((k) => USB_ID.test(k) && Number.parseInt(k, 16) === id);

/** Catalog paths for boards with this USB vendor and product id, from `usb.json`. */
export function usbCandidates(usbJson: unknown, vendorId: number, productId: number): string[] {
  const usb = isObject(usbJson) ? own(usbJson, 'usb') : undefined;
  if (!isObject(usb)) return [];
  const vkey = findId(usb, vendorId);
  const products = vkey ? usb[vkey] : undefined;
  if (!isObject(products)) return [];
  const pkey = findId(products, productId);
  const boards = pkey ? products[pkey] : undefined;
  if (!isObject(boards)) return [];
  return Object.keys(boards).filter(isCatalogPath).sort();
}

const hex4 = (n: number) => n.toString(16).padStart(4, '0');

/**
 * A profile for a catalog board. With a keymap (a VIA board) the keys carry its keycodes;
 * without one they are blank, to be filled by pressing each key.
 */
export function profileFromQmk(
  board: QmkBoard,
  layout: string,
  keymap: KeymapData | null,
  layoutTrusted: boolean,
  device?: { vendorId: number; productId: number },
): BoardProfile {
  const phys = Object.hasOwn(board.layouts, layout) ? board.layouts[layout] : undefined;
  if (!phys) throw new QmkError();
  const inferred = inferKeyPos(phys, board.rows);
  const drawn: ProfileKey[] = phys.map((ph) => {
    const [r, c] = ph.id.split(',').map(Number);
    return {
      id: ph.id,
      ...inferred.get(ph.id)!,
      cx: ph.cx,
      cy: ph.cy,
      w: ph.w,
      h: ph.h,
      rotation: ph.rotation,
      layers: keymap ? keymap.layers.map((l) => l[r]?.[c] ?? 0) : [],
    };
  });
  const keys = keymap ? rowsFromLetters(drawn) : drawn;
  const catalog: CatalogInfo = { path: board.path, layout };
  const base = { name: board.name, keys, encoders: [], layoutTrusted };
  if (!device) return { ...base, id: `qmk-${board.path}-${layout}`, source: 'manual', catalog };
  const { vendorId, productId } = device;
  return {
    ...base,
    id: `via-${hex4(vendorId)}-${hex4(productId)}`,
    source: 'via',
    via: { ...catalog, vendorId, productId, rows: board.rows, cols: board.cols },
  };
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

/** True when every letter types from a drawn key on the base layer: the keymap fits this layout. */
export function allLettersOnBase(p: BoardProfile): boolean {
  const chars = new Set(boardFromProfile(p).keys.map(charOfKey));
  return LETTERS.every((l) => chars.has(l));
}
