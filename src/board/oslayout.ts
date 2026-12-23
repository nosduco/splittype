import { codeToHid, hidToChars } from './hidcodes';
import type { BoardProfile } from './profile';

/** The punctuation, number and symbol keys lessons teach. Many layouts keep the US letters and move these. */
const MARK_CODES = new Set([
  'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Backquote',
  ...Array.from({ length: 10 }, (_, d) => `Digit${d}`),
]);
const isLetter = (c: string) => /^[a-z]$/.test(c);

/** What one key press says about the computer's layout. */
export interface LayoutPress {
  /** What the key types on a US layout; letters in lower case. */
  char: string;
  /** It typed that. */
  us: boolean;
}

/**
 * Compares a press with a US layout, for the letters, numbers and symbols. Null when it says
 * nothing: another key, or one with Alt, AltGr, Ctrl or Cmd held, which type symbols on a US layout too.
 */
export function layoutPress(e: KeyboardEvent): LayoutPress | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.getModifierState('AltGraph')) return null;
  const letter = /^Key[A-Z]$/.test(e.code);
  if (!letter && !MARK_CODES.has(e.code)) return null;
  const chars = hidToChars(codeToHid(e.code)!)!;
  if (letter) return e.key.length === 1 ? { char: chars.base, us: e.key.toLowerCase() === chars.base } : null;
  // a dead key waits for the next one: its mark is not on this key
  if (e.key.length !== 1 && e.key !== 'Dead') return null;
  const char = e.shiftKey ? chars.shifted : chars.base;
  return { char, us: e.key === char };
}

const MODIFIERS = new Set(['Shift', 'Alt', 'AltGraph', 'Control', 'Meta', 'CapsLock']);

/**
 * layoutPress over a run of presses. The key after a dead key types an accented letter on every
 * layout that has one, and an input method types its own characters, so neither says anything.
 */
export function createLayoutReader(): (e: KeyboardEvent) => LayoutPress | null {
  let accent = false;
  return (e) => {
    if (MODIFIERS.has(e.key)) return null;
    const accented = accent;
    accent = e.key === 'Dead';
    return e.isComposing || (accented && !accent) ? null : layoutPress(e);
  };
}

/** The other character of a mark's key, when the plain press is the one that is off: both are elsewhere. */
function withShifted(char: string): string[] {
  for (const code of MARK_CODES) {
    const chars = hidToChars(codeToHid(code)!)!;
    if (chars.base === char) return [chars.base, chars.shifted];
  }
  return [char];
}

/**
 * The profile after a press. A letter that types another letter turns trust off; trust returns when
 * every such key has typed its own letter again, so one key in another language does no lasting harm.
 * A mark that is somewhere else only drops out of the hints and lessons. The same profile when nothing changed.
 */
export function withLayoutPress(p: BoardProfile, { char, us }: LayoutPress): BoardProfile {
  const off = p.offChars ?? [];
  if (us) {
    if (!off.includes(char)) return p;
    const offChars = off.filter((c) => c !== char);
    return { ...p, offChars, layoutTrusted: isLetter(char) ? !offChars.some(isLetter) : p.layoutTrusted };
  }
  if (off.includes(char)) return p;
  if (isLetter(char)) return { ...p, layoutTrusted: false, offChars: [...off.filter(isLetter), char] };
  // with the letters elsewhere too nothing is lit, so there is no wrong hint to take back
  if (!p.layoutTrusted) return p;
  return { ...p, offChars: [...off, ...withShifted(char).filter((c) => !off.includes(c))] };
}

/** The numbers, punctuation and symbols that are somewhere else on this computer. */
export const offMarks = (p: BoardProfile): string[] => (p.offChars ?? []).filter((c) => !isLetter(c));
