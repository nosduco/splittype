import { expect, test } from 'vitest';
import { decodeKeycode, renumberOld } from './keycodes';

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

/** Layers holding these codes on the first one; the rest are transparent. */
const layers = (codes: number[], count = 4) => [[codes], ...Array.from({ length: count - 1 }, () => [codes.map(() => 0x0001)])];

test('codes from firmware before QMK 0.19 become the ones used since', () => {
  // [before, since]: left Shift/F, right Shift/J, layer 2/Space, TO(1) in both old forms, MO, DF, TG, OSL, one-shot Shift, TT, Grave Escape, A
  const pairs = [
    [0x6209, 0x2209],
    [0x720d, 0x320d],
    [0x422c, 0x422c],
    [0x5011, 0x5201],
    [0x5001, 0x5201],
    [0x5102, 0x5222],
    [0x5203, 0x5243],
    [0x5301, 0x5261],
    [0x5402, 0x5282],
    [0x5502, 0x52a2],
    [0x5803, 0x52c3],
    [0x5c16, 0x7c16],
    [0x0004, 0x0004],
  ];
  expect(renumberOld(layers(pairs.map(([before]) => before)))[0][0]).toEqual(pairs.map(([, since]) => since));
});

test('an old layer key is enough to tell when it names a layer the board has', () => {
  expect(renumberOld(layers([0x5101, 0x7209]))[0][0]).toEqual([0x5221, 0x3209]);
});

test('codes used since QMK 0.19 are left alone', () => {
  // Shift/F, MO(1), DF(1), swap hands, tap dance, bootloader, lighting, a keyboard's own code
  const now = layers([0x2209, 0x5221, 0x5241, 0x5601, 0x5702, 0x7c00, 0x7820, 0x7e01]);
  expect(renumberOld(now)).toEqual(now);
  // with more than eight layers, 0x5101 can be layer 8 with Ctrl held
  const many = layers([0x5101, 0x7820], 16);
  expect(renumberOld(many)).toEqual(many);
});
