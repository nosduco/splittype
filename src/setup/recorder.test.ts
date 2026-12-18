import { describe, expect, test } from 'vitest';
import { createPressRecorder, layoutMismatch, SETTLE_MS } from './recorder';

function press(codes: string[], t = 0) {
  const r = createPressRecorder();
  codes.forEach((c, i) => r.down(c, t + i, false));
  codes.forEach((c, i) => r.up(c, t + 10 + i));
  return r;
}
const after = (t: number) => t + 10 + SETTLE_MS + 50;

describe('press recorder', () => {
  test('a plain key commits after release and settle', () => {
    const r = press(['KeyA']);
    expect(r.settle(60)).toBeNull();
    expect(r.settle(after(0))).toEqual({ kind: 'key', keycode: 0x04 });
    expect(r.settle(after(0) + 500)).toBeNull();
  });

  test('nothing commits while a key is still held', () => {
    const r = createPressRecorder();
    r.down('KeyA', 0, false);
    expect(r.settle(1000)).toBeNull();
  });

  test('S(KC_9) commits a shifted keycode', () => {
    expect(press(['ShiftLeft', 'Digit9']).settle(after(0))).toEqual({ kind: 'key', keycode: 0x0226 });
  });

  test('a Shift key alone commits Shift', () => {
    expect(press(['ShiftLeft']).settle(after(0))).toEqual({ kind: 'key', keycode: 0xe1 });
  });

  test('auto-repeat is ignored', () => {
    const r = createPressRecorder();
    r.down('KeyA', 0, false);
    r.down('KeyA', 30, true);
    r.down('KeyA', 60, true);
    r.up('KeyA', 90);
    expect(r.settle(90 + SETTLE_MS + 1)).toEqual({ kind: 'key', keycode: 0x04 });
  });

  test('a media key commits nothing', () => {
    expect(press(['MediaPlayPause']).settle(after(0))).toEqual({ kind: 'nothing' });
  });

  test('a macro commits nothing', () => {
    const r = createPressRecorder();
    r.down('KeyH', 0, false);
    r.up('KeyH', 5);
    r.down('KeyI', 10, false);
    r.up('KeyI', 15);
    expect(r.settle(15 + SETTLE_MS + 1)).toEqual({ kind: 'nothing' });
  });

  test('Meh commits nothing', () => {
    expect(press(['ControlLeft', 'ShiftLeft', 'AltLeft']).settle(after(0))).toEqual({ kind: 'nothing' });
  });

  test('a shortcut key (Ctrl plus a letter) commits nothing', () => {
    expect(press(['ControlLeft', 'KeyC']).settle(after(0))).toEqual({ kind: 'nothing' });
  });
});

test('layoutMismatch compares letter keys with US', () => {
  expect(layoutMismatch('KeyZ', 'y')).toBe(true);
  expect(layoutMismatch('KeyZ', 'Z')).toBe(false);
  expect(layoutMismatch('KeyZ', 'z')).toBe(false);
  expect(layoutMismatch('Digit1', '!')).toBe(false);
});
