import type { BoardProfile } from './profile';
import { generateShape, SHAPES } from './shapes';

/** HID usage ids for the keys the standard keyboard uses. */
const HID: Record<string, number> = {
  ...Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map((c, i) => [c, 0x04 + i])),
  ...Object.fromEntries([...'1234567890'].map((c, i) => [c, 0x1e + i])),
  Tab: 0x2b,
  Space: 0x2c,
  '-': 0x2d,
  '[': 0x2f,
  ';': 0x33,
  "'": 0x34,
  '`': 0x35,
  ',': 0x36,
  '.': 0x37,
  '/': 0x38,
  Caps: 0x39,
  LShift: 0xe1,
  RShift: 0xe5,
};

/** US QWERTY on a regular keyboard cut in half, by hand and row, from the outer column inward. */
const LAYOUT: Record<string, string[]> = {
  'L:number': ['`', '1', '2', '3', '4', '5'],
  'L:top': ['Tab', 'q', 'w', 'e', 'r', 't'],
  'L:home': ['Caps', 'a', 's', 'd', 'f', 'g'],
  'L:bottom': ['LShift', 'z', 'x', 'c', 'v', 'b'],
  'L:thumb': ['Space'],
  'R:number': ['-', '0', '9', '8', '7', '6'],
  'R:top': ['[', 'p', 'o', 'i', 'u', 'y'],
  'R:home': ["'", ';', 'l', 'k', 'j', 'h'],
  'R:bottom': ['RShift', '/', '.', ',', 'm', 'n'],
  'R:thumb': ['Space'],
};

/**
 * The board Skip gives: there is no standard split keyboard, and letters sit in the same place on
 * nearly every board, so a regular keyboard cut in half with US QWERTY is the honest default.
 */
export function standardKeyboard(layoutTrusted: boolean): BoardProfile {
  const shape = SHAPES['row-split'].defaults;
  const keys = generateShape(shape).map((k) => {
    const name = LAYOUT[`${k.hand}:${k.row}`]?.[k.row === 'thumb' ? 0 : k.col];
    return { ...k, layers: [name ? HID[name] : 0] };
  });
  return { id: 'standard', name: 'Standard keyboard', source: 'manual', keys, encoders: [], layoutTrusted, shape };
}
