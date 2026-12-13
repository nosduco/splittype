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
