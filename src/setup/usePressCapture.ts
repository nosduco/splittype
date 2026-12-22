import { useEffect, useMemo, useRef } from 'react';
import { createLayoutReader } from '../board/oslayout';
import { createPressRecorder, type PressRecorder } from './recorder';

const TICK_MS = 30;

/**
 * While active, setup owns the keyboard: every press is read like the press pass reads it (a press
 * commits once all keys are up) and handed to onPress as its keycode, 0 for a press that types
 * nothing. A letter that types another letter calls onMismatch (the computer's layout is not US).
 */
export function usePressCapture(active: boolean, onPress: (keycode: number) => void, onMismatch: () => void): { reset(): void } {
  const recorder = useRef<PressRecorder | null>(null);
  const handlers = useRef({ onPress, onMismatch });
  handlers.current = { onPress, onMismatch };

  useEffect(() => {
    if (!active) return;
    const rec = createPressRecorder();
    const read = createLayoutReader();
    recorder.current = rec;
    // a key that took focus away (Super, Alt-Tab) never sends its release here
    const lost = () => rec.reset();
    const hidden = () => {
      if (document.visibilityState === 'hidden') rec.reset();
    };
    // no scrolling, focus moves, or shortcuts behind setup
    const down = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const said = read(e);
      if (said && !said.us && /[a-z]/.test(said.char)) handlers.current.onMismatch();
      rec.down(e.code, Date.now(), e.repeat);
    };
    const up = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      rec.up(e.code, Date.now());
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', lost);
    document.addEventListener('visibilitychange', hidden);
    const tick = setInterval(() => {
      const press = rec.settle(Date.now());
      if (press) handlers.current.onPress(press.kind === 'key' ? press.keycode : 0);
    }, TICK_MS);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', lost);
      document.removeEventListener('visibilitychange', hidden);
      recorder.current = null;
      clearInterval(tick);
    };
  }, [active]);

  return useMemo(() => ({ reset: () => recorder.current?.reset() }), []);
}
