import { useLayoutEffect, useRef } from 'react';
import type { ShiftSide, Stroke } from './types';

export class ShiftTracker {
  private l = false;
  private r = false;

  down(code: string): void {
    if (code === 'ShiftLeft') this.l = true;
    if (code === 'ShiftRight') this.r = true;
  }

  up(code: string): void {
    if (code === 'ShiftLeft') this.l = false;
    if (code === 'ShiftRight') this.r = false;
  }

  reset(): void {
    this.l = false;
    this.r = false;
  }

  side(): ShiftSide {
    if (this.l && this.r) return 'both';
    if (this.l) return 'L';
    if (this.r) return 'R';
    return 'none';
  }
}

/** Turns a keydown into a stroke, or null when the trainer ignores it. */
export function toStroke(e: KeyboardEvent, shift: ShiftTracker, now: number): Stroke | null {
  if (e.altKey || e.metaKey) return null;
  if (e.key === 'Backspace') {
    return { t: now, code: e.code, kind: e.ctrlKey ? 'clear-word' : 'backspace', ch: null, shiftSide: 'none' };
  }
  if (e.repeat || e.ctrlKey || e.key.length !== 1) return null;
  // e.shiftKey is the truth for "is Shift held"; the tracker only says which side.
  let shiftSide: ShiftSide = 'none';
  if (e.shiftKey) shiftSide = shift.side() === 'none' ? 'both' : shift.side();
  return { t: now, code: e.code, kind: 'char', ch: e.key, shiftSide };
}

export function useKeyCapture(onStroke: (s: Stroke) => void, enabled: boolean): void {
  const handler = useRef(onStroke);
  handler.current = onStroke;

  // Layout effect: the listener is live as soon as the text is on screen, so no first key is lost.
  useLayoutEffect(() => {
    if (!enabled) return;
    const shift = new ShiftTracker();
    const keydown = (e: KeyboardEvent) => {
      shift.down(e.code);
      const s = toStroke(e, shift, Date.now());
      if (s || e.key === 'Tab') e.preventDefault();
      if (s) handler.current(s);
    };
    const keyup = (e: KeyboardEvent) => shift.up(e.code);
    const reset = () => shift.reset();
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [enabled]);
}
