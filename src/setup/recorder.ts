import { codeToHid } from '../board/hidcodes';

/** What one physical key sent during setup: a keycode, or nothing the trainer can use. */
export type Press = { kind: 'key'; keycode: number } | { kind: 'nothing' };

/** A key is committed once every key is up and nothing new arrived for this long (macros send several). */
export const SETTLE_MS = 120;

const SHIFT_CODES = new Set(['ShiftLeft', 'ShiftRight']);
const MODIFIER_CODES = new Set([...SHIFT_CODES, 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight']);
/** QMK's left Shift modifier bit in a 16-bit keycode: S(kc). */
const QMK_LSFT = 0x0200;

export interface PressRecorder {
  down(code: string, t: number, repeat: boolean): void;
  up(code: string, t: number): void;
  /** The committed press once every key is up and no event arrived for SETTLE_MS; else null. */
  settle(now: number): Press | null;
  /** Forgets everything held or seen: a release that went to another window never arrives. */
  reset(): void;
}

function commit(codes: string[]): Press {
  const mods = codes.filter((c) => MODIFIER_CODES.has(c));
  const keys = codes.filter((c) => !MODIFIER_CODES.has(c));
  if (keys.length === 0) {
    const hid = mods.length === 1 ? codeToHid(mods[0]) : null;
    return hid === null ? { kind: 'nothing' } : { kind: 'key', keycode: hid };
  }
  // one key, alone or with the Shift the board itself sent (a shifted keycode such as S(KC_9))
  if (keys.length > 1 || mods.some((m) => !SHIFT_CODES.has(m))) return { kind: 'nothing' };
  const hid = codeToHid(keys[0]);
  if (hid === null) return { kind: 'nothing' };
  return { kind: 'key', keycode: mods.length ? QMK_LSFT | hid : hid };
}

export function createPressRecorder(): PressRecorder {
  let seen: string[] = [];
  const held = new Set<string>();
  let last = -Infinity;
  return {
    down(code, t, repeat) {
      if (repeat) return;
      held.add(code);
      if (!seen.includes(code)) seen.push(code);
      last = t;
    },
    up(code, t) {
      if (!held.delete(code)) return;
      last = t;
    },
    settle(now) {
      if (!seen.length || held.size > 0 || now - last < SETTLE_MS) return null;
      const press = commit(seen);
      seen = [];
      return press;
    },
    reset() {
      seen = [];
      held.clear();
    },
  };
}

/** True when a letter key types a different letter than on a US layout: the OS layout is not US. */
export function layoutMismatch(code: string, key: string): boolean {
  const m = /^Key([A-Z])$/.exec(code);
  if (!m || key.length !== 1) return false;
  return key.toLowerCase() !== m[1].toLowerCase();
}
