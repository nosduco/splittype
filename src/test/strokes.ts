import { hidToChars, hidToCode } from '../board/hidcodes';
import type { Stroke } from '../typing/types';

export function codeForChar(ch: string): string {
  for (let hid = 0; hid < 0x100; hid++) {
    const chars = hidToChars(hid);
    if (chars && (chars.base === ch || chars.shifted === ch)) return hidToCode(hid)!;
  }
  return 'Unidentified';
}

export function isShiftedChar(ch: string): boolean {
  for (let hid = 0; hid < 0x100; hid++) {
    const chars = hidToChars(hid);
    if (chars && chars.base === ch) return false;
    if (chars && chars.shifted === ch) return true;
  }
  return false;
}

let clock = 0;
export function ch(c: string, shiftSide: Stroke['shiftSide'] = isShiftedChar(c) ? 'R' : 'none', t?: number): Stroke {
  clock += 200;
  return { t: t ?? clock, code: codeForChar(c), kind: 'char', ch: c, shiftSide };
}
export const s = (text: string): Stroke[] => [...text].map((c) => ch(c));
export const BS = (): Stroke => ({ t: (clock += 200), code: 'Backspace', kind: 'backspace', ch: null, shiftSide: 'none' });
export const space = (): Stroke => ch(' ');
