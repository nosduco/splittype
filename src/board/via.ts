import type { Catalog } from './catalog';
import type { KeymapData } from './keymap';
import type { BoardProfile } from './profile';
import { allLettersOnBase, profileFromQmk, QmkError, type QmkBoard } from './qmk';
import { isBoard, readKeymap, webHidAvailable, withBoard } from './webhid';

/**
 * VIA boards answer keymap reads but do not hold their layout: that comes from QMK's catalog,
 * matched by USB id. Only the allowlisted reads (0x02 layout options, 0x11, 0x12) are sent.
 * This module must not import vial.ts (vial.ts imports it).
 */

export interface ViaDevice {
  vendorId: number;
  productId: number;
  /** What the board calls itself over USB, to search the catalog when its id matches nothing. */
  productName: string;
  readKeymap(rows: number, cols: number): Promise<KeymapData>;
}

export function viaDevice(device: HIDDevice): ViaDevice {
  return {
    vendorId: device.vendorId,
    productId: device.productId,
    productName: device.productName ?? '',
    readKeymap: (rows, cols) => withBoard(device, (client) => readKeymap(client, rows, cols)),
  };
}

export const VIA_CATALOG_DOWN = 'Could not reach the QMK catalog to draw this board. Pick a shape instead.';

/** More boards than this sharing one USB id is a generic id: searching by name works better. */
const MAX_CHOICES = 8;

export type ViaMatch = { kind: 'board'; board: QmkBoard } | { kind: 'choose'; candidates: string[] } | { kind: 'search'; query: string };

/** Which catalog board this VIA board is. Rejects with CatalogError when the catalog cannot be reached. */
export async function matchVia(dev: ViaDevice, catalog: Catalog): Promise<ViaMatch> {
  const candidates = await catalog.usb(dev.vendorId, dev.productId);
  const search: ViaMatch = { kind: 'search', query: dev.productName };
  if (candidates.length === 1) {
    try {
      return { kind: 'board', board: await catalog.board(candidates[0]) };
    } catch (err) {
      if (err instanceof QmkError) return search;
      throw err;
    }
  }
  if (candidates.length > 1 && candidates.length <= MAX_CHOICES) return { kind: 'choose', candidates };
  return search;
}

const KC_TRNS = 0x0001;

/**
 * Whether a keymap drawn on a catalog layout fits the board: every letter on the base layer, and
 * no transparent key there. A real base layer has none; a wrong, bigger matrix pulls the start of
 * layer 1 into layer 0, and upper layers are mostly transparent.
 */
export function viaReadMatches(p: BoardProfile): boolean {
  return allLettersOnBase(p) && !p.keys.some((k) => k.layers[0] === KC_TRNS);
}

export type ViaResult = { kind: 'ready'; profile: BoardProfile; keymap: KeymapData } | { kind: 'mismatch' };

/**
 * Reads the keymap at the catalog's matrix size and draws it on the chosen layout. VIA cannot
 * report its own matrix size, so a wrong catalog board reads a scrambled keymap: see viaReadMatches.
 */
export async function readVia(dev: ViaDevice, board: QmkBoard, layout: string, layoutTrusted: boolean): Promise<ViaResult> {
  const keymap = await dev.readKeymap(board.rows, board.cols);
  const profile = profileFromQmk(board, layout, keymap, layoutTrusted, { vendorId: dev.vendorId, productId: dev.productId });
  return viaReadMatches(profile) ? { kind: 'ready', profile, keymap } : { kind: 'mismatch' };
}

/** The keymap of the profile's own VIA board, if the browser already granted it; null otherwise. */
export async function refreshViaBoard(p: BoardProfile): Promise<KeymapData | null> {
  const want = p.via;
  if (!want || !webHidAvailable()) return null;
  const device = (await navigator.hid.getDevices()).find((d) => isBoard(d) && d.vendorId === want.vendorId && d.productId === want.productId);
  return device ? viaDevice(device).readKeymap(want.rows, want.cols) : null;
}
