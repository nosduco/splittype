interface HidEntry {
  code: string;
  base?: string;
  shifted?: string;
  label?: string;
}

const TABLE = new Map<number, HidEntry>();

for (let i = 0; i < 26; i++) {
  const c = String.fromCharCode(97 + i);
  TABLE.set(0x04 + i, { code: `Key${c.toUpperCase()}`, base: c, shifted: c.toUpperCase() });
}
const DIGITS = '1234567890';
const DIGIT_SHIFTED = '!@#$%^&*()';
for (let i = 0; i < 10; i++) {
  TABLE.set(0x1e + i, { code: `Digit${DIGITS[i]}`, base: DIGITS[i], shifted: DIGIT_SHIFTED[i] });
}
const NAMED: [number, HidEntry][] = [
  [0x28, { code: 'Enter', label: 'Enter' }],
  [0x29, { code: 'Escape', label: 'Esc' }],
  [0x2a, { code: 'Backspace', label: 'Bksp' }],
  [0x2b, { code: 'Tab', label: 'Tab' }],
  [0x2c, { code: 'Space', base: ' ', shifted: ' ', label: 'Space' }],
  [0x2d, { code: 'Minus', base: '-', shifted: '_' }],
  [0x2e, { code: 'Equal', base: '=', shifted: '+' }],
  [0x2f, { code: 'BracketLeft', base: '[', shifted: '{' }],
  [0x30, { code: 'BracketRight', base: ']', shifted: '}' }],
  [0x31, { code: 'Backslash', base: '\\', shifted: '|' }],
  [0x33, { code: 'Semicolon', base: ';', shifted: ':' }],
  [0x34, { code: 'Quote', base: "'", shifted: '"' }],
  [0x35, { code: 'Backquote', base: '`', shifted: '~' }],
  [0x36, { code: 'Comma', base: ',', shifted: '<' }],
  [0x37, { code: 'Period', base: '.', shifted: '>' }],
  [0x38, { code: 'Slash', base: '/', shifted: '?' }],
  [0x39, { code: 'CapsLock', label: 'Caps' }],
  [0x46, { code: 'PrintScreen', label: 'PrtSc' }],
  [0x47, { code: 'ScrollLock', label: 'ScrLk' }],
  [0x48, { code: 'Pause', label: 'Pause' }],
  [0x49, { code: 'Insert', label: 'Ins' }],
  [0x4a, { code: 'Home', label: 'Home' }],
  [0x4b, { code: 'PageUp', label: 'PgUp' }],
  [0x4c, { code: 'Delete', label: 'Del' }],
  [0x4d, { code: 'End', label: 'End' }],
  [0x4e, { code: 'PageDown', label: 'PgDn' }],
  [0x4f, { code: 'ArrowRight', label: 'Right' }],
  [0x50, { code: 'ArrowLeft', label: 'Left' }],
  [0x51, { code: 'ArrowDown', label: 'Down' }],
  [0x52, { code: 'ArrowUp', label: 'Up' }],
  [0xe0, { code: 'ControlLeft', label: 'Ctrl' }],
  [0xe1, { code: 'ShiftLeft', label: 'Shift' }],
  [0xe2, { code: 'AltLeft', label: 'Alt' }],
  [0xe3, { code: 'MetaLeft', label: 'Gui' }],
  [0xe4, { code: 'ControlRight', label: 'Ctrl' }],
  [0xe5, { code: 'ShiftRight', label: 'Shift' }],
  [0xe6, { code: 'AltRight', label: 'Alt' }],
  [0xe7, { code: 'MetaRight', label: 'Gui' }],
];
for (const [hid, e] of NAMED) TABLE.set(hid, e);
for (let i = 0; i < 12; i++) TABLE.set(0x3a + i, { code: `F${i + 1}`, label: `F${i + 1}` });

const BY_CODE = new Map<string, number>([...TABLE.entries()].map(([hid, e]) => [e.code, hid]));

export const SHIFT_HIDS = { L: 0xe1, R: 0xe5 } as const;

export function hidToCode(hid: number): string | null {
  return TABLE.get(hid)?.code ?? null;
}

export function codeToHid(code: string): number | null {
  return BY_CODE.get(code) ?? null;
}

export function hidToChars(hid: number): { base: string; shifted: string } | null {
  const e = TABLE.get(hid);
  if (!e || e.base === undefined || e.shifted === undefined) return null;
  return { base: e.base, shifted: e.shifted };
}

export function hidLabel(hid: number): string {
  const e = TABLE.get(hid);
  if (!e) return hid === 0xae ? 'Play' : `0x${hid.toString(16)}`;
  if (e.label) return e.label;
  return e.base!.toUpperCase();
}
