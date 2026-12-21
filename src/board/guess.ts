import type { Hand, RowName } from './geometry';
import { rowStaggered } from './infer';
import type { ProfileKey } from './profile';

/**
 * What each key types, guessed from where it sits. Measured on 49 shipped keymaps (QMK and Vial
 * defaults of popular split boards): letters sit in their QWERTY places on 42, and the one column
 * outside the pinky letters holds the keys below most often. Thumbs vary too much to guess,
 * except that the thumb mirroring Space is most often Enter.
 */

export const SPACE = 0x2c;
export const ENTER = 0x28;

const LETTER = (c: string) => 0x04 + c.charCodeAt(0) - 97;
const DIGIT = (d: string) => (d === '0' ? 0x27 : 0x1e + Number(d) - 1);

/** Per hand and row, from the first inner column (offset 1) out to the column outside the pinky (offset -4). */
const TABLE: Partial<Record<`${Hand}:${RowName}`, number[]>> = {
  'L:number': [DIGIT('5'), DIGIT('4'), DIGIT('3'), DIGIT('2'), DIGIT('1'), 0x29],
  'L:top': [...'trewq'].map(LETTER).concat(0x2b),
  'L:home': [...'gfdsa'].map(LETTER).concat(0xe0),
  'L:bottom': [...'bvcxz'].map(LETTER).concat(0xe1),
  'R:number': [DIGIT('6'), DIGIT('7'), DIGIT('8'), DIGIT('9'), DIGIT('0'), 0x2d],
  'R:top': [...'yuiop'].map(LETTER).concat(0x2a),
  'R:home': [...'hjkl'].map(LETTER).concat(0x33, 0x34),
  'R:bottom': [...'nm'].map(LETTER).concat(0x36, 0x37, 0x38, 0xe5),
};

/**
 * A regular keyboard cut in half: US keys by hand and row, from column 6 (the left 6, past T) down
 * to column -2 (Backspace and \\ past ] on the right), as the standard keyboard numbers columns.
 */
const ROW_TABLE: Partial<Record<`${Hand}:${RowName}`, (number | undefined)[]>> = {
  'L:number': [DIGIT('6'), DIGIT('5'), DIGIT('4'), DIGIT('3'), DIGIT('2'), DIGIT('1'), 0x35],
  'L:top': [undefined, ...[...'trewq'].map(LETTER), 0x2b],
  'L:home': [undefined, ...[...'gfdsa'].map(LETTER), 0x39],
  'L:bottom': [undefined, ...[...'bvcxz'].map(LETTER), 0xe1],
  'R:number': [undefined, DIGIT('6'), DIGIT('7'), DIGIT('8'), DIGIT('9'), DIGIT('0'), 0x2d, 0x2e, 0x2a],
  'R:top': [undefined, ...[...'yuiop'].map(LETTER), 0x2f, 0x30, 0x31],
  'R:home': [undefined, ...[...'hjkl'].map(LETTER), 0x33, 0x34, ENTER],
  'R:bottom': [undefined, ...[...'nm'].map(LETTER), 0x36, 0x37, 0x38, 0xe5],
};

/** The index finger's home column of one hand: letters are placed relative to it. */
function indexHome(keys: ProfileKey[], hand: Hand): number | null {
  const fingers = keys.filter((k) => k.hand === hand && k.row !== 'thumb');
  // a half the inference could not read puts every key on the index finger: guess nothing there
  if (!fingers.some((k) => k.finger !== 'index')) return null;
  const index = fingers.filter((k) => k.finger === 'index' && !k.inner);
  const home = index.filter((k) => k.row === 'home');
  const cols = (home.length ? home : index).map((k) => k.col);
  return cols.length ? Math.max(...cols) : null;
}

/** A hand's thumb keys, innermost first. */
function thumbsInsideFirst(keys: ProfileKey[], hand: Hand): ProfileKey[] {
  return keys.filter((k) => k.hand === hand && k.row === 'thumb').sort((a, b) => (hand === 'L' ? b.cx - a.cx : a.cx - b.cx));
}

/**
 * Every key's base-layer code, guessed from its hand, row and column. `spaceId` is the key the
 * person clicked as Space; when it is a thumb, the other hand's thumb in the same place counted
 * from the inside is guessed as Enter. Unknown keys type nothing (0). Stateless: a new click
 * recomputes everything from the geometry.
 */
export function guessKeys(keys: ProfileKey[], spaceId: string | null): ProfileKey[] {
  const home: Record<Hand, number | null> = { L: indexHome(keys, 'L'), R: indexHome(keys, 'R') };
  const byRows = rowStaggered(keys);
  const codes = new Map<string, number>();
  for (const k of keys) {
    const f = home[k.hand];
    const row = (byRows ? ROW_TABLE : TABLE)[`${k.hand}:${k.row}`];
    const code = f === null || !row ? undefined : byRows ? row[6 - k.col] : row[1 - (k.col - f)];
    codes.set(k.id, code ?? 0);
  }
  const space = keys.find((k) => k.id === spaceId);
  if (space) {
    codes.set(space.id, SPACE);
    if (space.row === 'thumb') {
      const rank = thumbsInsideFirst(keys, space.hand).findIndex((k) => k.id === space.id);
      const mirror = thumbsInsideFirst(keys, space.hand === 'L' ? 'R' : 'L')[rank];
      // a space bar on each half: the other one is Space too
      if (mirror) codes.set(mirror.id, mirror.w >= 2 ? SPACE : ENTER);
    }
  }
  return keys.map((k) => ({ ...k, layers: [codes.get(k.id) ?? 0] }));
}
