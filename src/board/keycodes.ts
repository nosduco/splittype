import { hidLabel } from './hidcodes';

export type LayerOp = 'MO' | 'TO' | 'TG' | 'DF' | 'OSL' | 'TT';

export type Keycode =
  | { kind: 'none' }
  | { kind: 'trans' }
  | { kind: 'basic'; hid: number; mods: number }
  | { kind: 'modtap'; hid: number; mods: number }
  | { kind: 'layertap'; hid: number; layer: number }
  | { kind: 'layer'; op: LayerOp; layer: number }
  | { kind: 'gesc' }
  | { kind: 'other'; raw: number };

/** Mod mask bits used by QMK: 1 Ctrl, 2 Shift, 4 Alt, 8 Gui, 0x10 right-hand. */
export const MOD_SHIFT = 0x02;

const LAYER_OPS: [number, LayerOp][] = [
  [0x5200, 'TO'],
  [0x5220, 'MO'],
  [0x5240, 'DF'],
  [0x5260, 'TG'],
  [0x5280, 'OSL'],
  [0x52c0, 'TT'],
];

export function decodeKeycode(raw: number): Keycode {
  if (raw === 0x0000) return { kind: 'none' };
  if (raw === 0x0001) return { kind: 'trans' };
  if (raw <= 0x00ff) return { kind: 'basic', hid: raw, mods: 0 };
  if (raw <= 0x1fff) return { kind: 'basic', hid: raw & 0xff, mods: (raw >> 8) & 0x1f };
  if (raw <= 0x3fff) return { kind: 'modtap', hid: raw & 0xff, mods: (raw >> 8) & 0x1f };
  if (raw <= 0x4fff) return { kind: 'layertap', hid: raw & 0xff, layer: (raw >> 8) & 0xf };
  for (const [base, op] of LAYER_OPS) {
    if (raw >= base && raw < base + 0x20) return { kind: 'layer', op, layer: raw - base };
  }
  if (raw === 0x7c16) return { kind: 'gesc' };
  return { kind: 'other', raw };
}

/** Start of each range before QMK 0.19 (November 2022), its start since, and the bits that say which key it is. */
const RENUMBERED: [before: number, since: number, bits: number][] = [
  // older versions also set bit 4 in TO
  [0x5000, 0x5200, 0x0f],
  [0x5100, 0x5220, 0x1f],
  [0x5200, 0x5240, 0x1f],
  [0x5300, 0x5260, 0x1f],
  [0x5400, 0x5280, 0x1f],
  // one-shot mods
  [0x5500, 0x52a0, 0x1f],
  [0x5800, 0x52c0, 0x1f],
];
const OLD_MOD_TAP = 0x6000;
const OLD_GESC = 0x5c16;

/**
 * Whether these layers use the codes from before QMK 0.19. Nothing since uses 0x5800 to 0x6fff, where
 * mod-taps with a left-hand mod were. 0x5100 to 0x511f was MO and is now a key on layer 8 or up, so on
 * a board with at most eight layers it can only be the old MO.
 */
function usesOldCodes(layers: number[][][]): boolean {
  return layers.some((rows) =>
    rows.some((row) => row.some((c) => (c >= 0x5800 && c < 0x7000) || (layers.length <= 8 && c >= 0x5100 && c < 0x5100 + layers.length))),
  );
}

function renumber(raw: number): number {
  if (raw === OLD_GESC) return 0x7c16;
  if (raw >= OLD_MOD_TAP && raw < 0x8000) return raw - OLD_MOD_TAP + 0x2000;
  const range = RENUMBERED.find(([before]) => (raw & 0xff00) === before);
  return range ? range[1] | (raw & range[2]) : raw;
}

/** The layers in the codes used since QMK 0.19, whichever firmware they came from. */
export function renumberOld(layers: number[][][]): number[][][] {
  return usesOldCodes(layers) ? layers.map((rows) => rows.map((row) => row.map(renumber))) : layers;
}

/** The HID usage a key sends when tapped, if it sends one. */
export function tapHid(k: Keycode): number | null {
  if (k.kind === 'basic' || k.kind === 'modtap' || k.kind === 'layertap') return k.hid;
  return null;
}

function modsLabel(mods: number): string {
  const names = [
    [1, 'C'],
    [2, 'S'],
    [4, 'A'],
    [8, 'G'],
  ] as const;
  return (mods & 0x10 ? 'R' : '') + names.filter(([b]) => mods & b).map(([, n]) => n).join('');
}

export function keycodeLabel(k: Keycode): string {
  switch (k.kind) {
    case 'none':
      return '';
    case 'trans':
      return '▽';
    case 'basic':
      return k.mods ? `${modsLabel(k.mods)}(${hidLabel(k.hid)})` : hidLabel(k.hid);
    case 'modtap':
      return `${hidLabel(k.hid)}/${modsLabel(k.mods)}`;
    case 'layertap':
      return `${hidLabel(k.hid)}/L${k.layer}`;
    case 'layer':
      return `${k.op}(${k.layer})`;
    case 'gesc':
      return 'Esc';
    case 'other':
      return `0x${k.raw.toString(16)}`;
  }
}
