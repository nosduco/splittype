import { expect, test } from 'vitest';
import { decodeKeycode } from './keycodes';

test('decodes QMK keycode ranges', () => {
  expect(decodeKeycode(0x0000)).toEqual({ kind: 'none' });
  expect(decodeKeycode(0x0001)).toEqual({ kind: 'trans' });
  expect(decodeKeycode(0x0004)).toEqual({ kind: 'basic', hid: 4, mods: 0 });
  expect(decodeKeycode(0x0204)).toEqual({ kind: 'basic', hid: 4, mods: 2 });
  expect(decodeKeycode(0x2204)).toEqual({ kind: 'modtap', hid: 4, mods: 2 });
  expect(decodeKeycode(0x4104)).toEqual({ kind: 'layertap', hid: 4, layer: 1 });
  expect(decodeKeycode(0x5223)).toEqual({ kind: 'layer', op: 'MO', layer: 3 });
  expect(decodeKeycode(0x7c16)).toEqual({ kind: 'gesc' });
  expect(decodeKeycode(0x7c00)).toEqual({ kind: 'other', raw: 0x7c00 });
});
