import { act, renderHook } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ShiftTracker, toStroke, useKeyCapture } from './input';
import type { Stroke } from './types';

const kd = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { cancelable: true, ...init });
const sh = new ShiftTracker();

test('char, repeat, backspace, ctrl', () => {
  expect(toStroke(kd({ key: 'a', code: 'KeyA' }), sh, 0)).toMatchObject({ kind: 'char', ch: 'a', shiftSide: 'none' });
  expect(toStroke(kd({ key: 'a', code: 'KeyA', repeat: true }), sh, 0)).toBeNull();
  expect(toStroke(kd({ key: 'Backspace', code: 'Backspace', repeat: true }), sh, 0)?.kind).toBe('backspace');
  expect(toStroke(kd({ key: 'Backspace', code: 'Backspace', ctrlKey: true }), sh, 0)?.kind).toBe('clear-word');
  expect(toStroke(kd({ key: 'c', code: 'KeyC', ctrlKey: true }), sh, 0)).toBeNull();
});

function capture() {
  const strokes: Stroke[] = [];
  const onStroke = vi.fn((s: Stroke) => strokes.push(s));
  renderHook(() => useKeyCapture(onStroke, true));
  const dispatch = (init: KeyboardEventInit, type: 'keydown' | 'keyup' = 'keydown') => {
    const e = new KeyboardEvent(type, { cancelable: true, ...init });
    act(() => {
      window.dispatchEvent(e);
    });
    return e;
  };
  return { strokes, dispatch };
}

test('shift side tracking and reset on blur', () => {
  const { strokes, dispatch } = capture();
  dispatch({ key: 'Shift', code: 'ShiftLeft', shiftKey: true });
  dispatch({ key: 'A', code: 'KeyA', shiftKey: true });
  expect(strokes.at(-1)?.shiftSide).toBe('L');
  act(() => {
    window.dispatchEvent(new Event('blur'));
  });
  dispatch({ key: 'Shift', code: 'ShiftRight', shiftKey: true });
  dispatch({ key: 'B', code: 'KeyB', shiftKey: true });
  expect(strokes.at(-1)?.shiftSide).toBe('R');
});

test('consumed keys prevent default', () => {
  const { dispatch } = capture();
  const codes: Record<string, string> = { ' ': 'Space', '/': 'Slash', "'": 'Quote', a: 'KeyA', Backspace: 'Backspace' };
  for (const k of Object.keys(codes)) expect(dispatch({ key: k, code: codes[k] }).defaultPrevented).toBe(true);
});

test('Tab is left to the browser, so the keyboard alone can reach the tabs and Settings', () => {
  const { dispatch } = capture();
  expect(dispatch({ key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(false);
  expect(dispatch({ key: 'Tab', code: 'Tab', shiftKey: true }).defaultPrevented).toBe(false);
});
