import type { RowName } from '../board/geometry';
import { charOfKey, resolveChar, type Board } from '../board/keymap';
import { isGraduated, isStale, keyAccuracy, keyWpm, MIN_ATTEMPTS, needsSpeed, SHIFT_KEY, type KeyStat, type KeyStatus } from '../stats/keystats';

const PINKY_WEIGHT = 1.25;

export const LESSON_KEYS = "abcdefghijklmnopqrstuvwxyz,.;'/".split('');

export interface LessonProgress {
  groupIndex: number;
  stage: 'letters' | 'shift' | 'numbers' | 'symbols' | 'ngrams';
  /** How many groups of numbers and symbols are open. */
  extraOpen?: number;
}

export const INITIAL_PROGRESS: LessonProgress = { groupIndex: 0, stage: 'letters' };

/**
 * Lesson characters this board types on its base layer. Layer characters are not taught, and
 * neither is punctuation the computer has on another key.
 */
export function lessonKeys(board: Board): string[] {
  const onBase = new Set(board.keys.map(charOfKey));
  return LESSON_KEYS.filter((c) => onBase.has(c) && !board.off.has(c));
}

type Slot = [RowName, number[]];

/**
 * Positions by row and by column counted from the index finger's home column (d = 0, + inward):
 * the four home fingers, the inner index key, then the top and bottom rows from the strongest
 * fingers outward. Both hands unlock together.
 */
const UNLOCK_ORDER: Slot[] = [
  ['home', [-3, -2, -1, 0]],
  ['home', [1]],
  ['top', [-1]],
  ['top', [0]],
  ['top', [-2]],
  ['top', [1]],
  ['top', [-3]],
  ['bottom', [-1]],
  ['bottom', [0]],
  ['bottom', [-2]],
  ['bottom', [1]],
  ['bottom', [-3]],
];
const LEFTOVER_ROWS: RowName[] = ['top', 'home', 'bottom', 'number', 'extra', 'thumb'];

export function unlockGroups(board: Board): string[][] {
  const teach = new Set(lessonKeys(board));
  const indexHome = new Map<string, number>();
  for (const k of board.keys) {
    if (k.finger !== 'index' || k.row !== 'home') continue;
    indexHome.set(k.hand, Math.min(indexHome.get(k.hand) ?? Infinity, k.col));
  }
  const slots = board.keys.flatMap((k) => {
    const ch = charOfKey(k);
    const home = indexHome.get(k.hand);
    return ch !== null && teach.has(ch) && home !== undefined ? [{ ch, hand: k.hand, row: k.row, d: k.col - home }] : [];
  });
  type Slotted = (typeof slots)[number];
  // left hand outer to inner, then right hand inner to outer, as the hands sit on the board
  const ordered = (xs: Slotted[]) => [
    ...xs.filter((x) => x.hand === 'L').sort((a, b) => a.d - b.d),
    ...xs.filter((x) => x.hand === 'R').sort((a, b) => b.d - a.d),
  ];
  const placed = new Set<string>();
  const take = (xs: Slotted[]) =>
    ordered(xs)
      .map((x) => x.ch)
      .filter((c) => !placed.has(c) && (placed.add(c), true));
  const groups = UNLOCK_ORDER.map(([row, ds]) => take(slots.filter((x) => x.row === row && ds.includes(x.d))));
  const rest = slots.filter((x) => !placed.has(x.ch));
  const pairs = [...new Set(rest.map((x) => `${x.row}|${x.d}`))]
    .map((id) => id.split('|'))
    .map(([row, d]) => ({ row: row as RowName, d: Number(d) }))
    .sort((a, b) => LEFTOVER_ROWS.indexOf(a.row) - LEFTOVER_ROWS.indexOf(b.row) || Math.abs(a.d) - Math.abs(b.d));
  for (const { row, d } of pairs) groups.push(take(rest.filter((x) => x.row === row && x.d === d)));
  return groups.filter((g) => g.length > 0);
}

export interface ExtraGroup {
  stage: 'numbers' | 'symbols';
  keys: string[];
}

/** Numbers in the finger order of the top row, both hands together. */
const NUMBER_PAIRS = ['38', '47', '29', '56', '10'];
/** Symbols that belong together, roughly the most useful first. */
const SYMBOL_PAIRS = ['()', '-_', '!@', '#$', '%&', '=+', '[]', '{}', '*^', '\\|', '`~'];

/**
 * What opens after the capitals: numbers, then symbols, on any layer. Without what the board cannot
 * type or the computer has on another key; with the letters on other keys that is every symbol,
 * since some of them are dead keys there.
 */
export function extraGroups(board: Board): ExtraGroup[] {
  const of = (stage: ExtraGroup['stage'], pairs: string[]) =>
    pairs.map((p) => ({ stage, keys: [...p].filter((c) => resolveChar(board, c) !== null) })).filter((g) => g.keys.length > 0);
  return [...of('numbers', NUMBER_PAIRS), ...(board.layoutTrusted ? of('symbols', SYMBOL_PAIRS) : [])];
}

/** Opens the numbers and symbols from the `from`th group on, up to the first one not learned yet; after the last come the letter combinations. */
function openExtras(extras: ExtraGroup[], from: number, groupIndex: number, learned: (k: string) => boolean): LessonProgress {
  let i = from;
  while (i < extras.length && extras[i].keys.every(learned)) i++;
  return i < extras.length ? { groupIndex, stage: extras[i].stage, extraOpen: i + 1 } : { groupIndex, stage: 'ngrams', extraOpen: extras.length };
}

/** The letters the two index fingers rest on, left then right; none when the board does not say. */
export function homeIndexKeys(board: Board): string[] {
  if (!board.layoutTrusted) return [];
  const home = (['L', 'R'] as const).map((hand) => {
    const own = board.keys.filter((k) => k.hand === hand && k.row === 'home' && k.finger === 'index').sort((a, b) => a.col - b.col);
    return own.length ? charOfKey(own[0]) : null;
  });
  return home.every((c): c is string => c !== null && /^[a-z]$/.test(c)) ? home : [];
}

/**
 * Lesson progress rebuilt from per-key stats, for a board the saved progress does not belong to:
 * every leading group whose letters have all been learned counts as unlocked. One that slipped since
 * gets the focus, but does not lock the others again.
 */
export function progressFromStats(
  groups: string[][],
  stats: Map<string, KeyStat>,
  targetWpm: number,
  targetAcc: number,
  everGraduated: Set<string>,
  prev: LessonProgress,
  extras: ExtraGroup[] = [],
): LessonProgress {
  const learned = (k: string) => everGraduated.has(k) || isGraduated(stats.get(k), targetWpm, targetAcc);
  let done = 0;
  while (done < groups.length && groups[done].every(learned)) done++;
  if (done === groups.length) {
    const groupIndex = Math.max(0, groups.length - 1);
    return prev.stage === 'letters' || prev.stage === 'shift' ? { groupIndex, stage: prev.stage } : openExtras(extras, 0, groupIndex, learned);
  }
  return { groupIndex: Math.min(done, Math.max(0, groups.length - 1)), stage: 'letters' };
}

/**
 * Space has no stats of its own: it counts as learned once every key of the first lesson has been
 * learned, and stays so, so the board stops lighting it after every word.
 */
export function spaceStatus(board: Board, everGraduated: Set<string>): KeyStatus {
  return unlockGroups(board)[0]?.every((k) => everGraduated.has(k)) ? 'graduated' : 'learning';
}

export function unlockedKeys(groups: string[][], p: LessonProgress, extras: ExtraGroup[] = []): string[] {
  if (p.stage === 'letters') return groups.slice(0, p.groupIndex + 1).flat();
  return [...groups.flat(), ...extras.slice(0, p.extraOpen ?? 0).flatMap((g) => g.keys)];
}

/** Keys that graduated at some point and are now below target. */
export function slippedKeys(
  keys: string[],
  stats: Map<string, KeyStat>,
  targetWpm: number,
  targetAcc: number,
  everGraduated: Set<string>,
): string[] {
  return keys.filter((k) => everGraduated.has(k) && !isGraduated(stats.get(k), targetWpm, targetAcc, true));
}

/**
 * The key the next line works on. Learned keys left alone for a week come first, to see if they
 * held, but only when `recheck` says it is their turn while others hold back the next ones; then
 * those others; then, with all of them learned, the weakest letter. Numbers and symbols are only
 * checked on their turn: there are enough of them to take every line of someone who types a little.
 * Inside that choice, in order: too few attempts (new keys get sampled first), below the accuracy
 * target (worst accuracy first), below the speed target (slowest first), then the weakest learned
 * key. Pinkies weigh 1.25x inside each tier.
 */
export function focusKey(
  all: string[],
  stats: Map<string, KeyStat>,
  targetWpm: number,
  targetAcc: number,
  board: Board,
  everGraduated: Set<string> = new Set(),
  now = Date.now(),
  recheck = true,
): string {
  const stale = all.filter((k) => everGraduated.has(k) && isStale(stats.get(k), now));
  const unlearned = all.filter((k) => !isGraduated(stats.get(k), targetWpm, targetAcc, everGraduated.has(k)));
  const due = recheck ? stale : unlearned.length ? [] : stale.filter(needsSpeed);
  const timed = all.filter(needsSpeed);
  const keys = [due, unlearned, timed, all].find((ks) => ks.length > 0) ?? [];
  let best = keys[0];
  let bestRank: [number, number] = [Infinity, -Infinity];
  for (const key of keys) {
    const st = stats.get(key);
    const attempts = st?.samples.length ?? 0;
    const pinky = resolveChar(board, key)?.key.finger === 'pinky' ? PINKY_WEIGHT : 1;
    let rank: [number, number];
    if (attempts < MIN_ATTEMPTS) {
      rank = [0, (1 - attempts / MIN_ATTEMPTS) * pinky];
    } else {
      const acc = keyAccuracy(st!);
      const wpm = keyWpm(st!) ?? 0;
      if (acc < targetAcc - 1e-9) rank = [1, (targetAcc - acc) * pinky];
      else if (needsSpeed(key) && wpm < targetWpm) rank = [2, (1 - wpm / targetWpm) * pinky];
      else rank = [3, (1 / (acc * wpm)) * pinky];
    }
    // lower tier first; inside a tier, the bigger deficit wins
    if (rank[0] < bestRank[0] || (rank[0] === bestRank[0] && rank[1] > bestRank[1])) {
      bestRank = rank;
      best = key;
    }
  }
  return best;
}

export function advance(
  groups: string[][],
  p: LessonProgress,
  stats: Map<string, KeyStat>,
  targetWpm: number,
  targetAcc: number,
  everGraduated: Set<string> = new Set(),
  extras: ExtraGroup[] = [],
): LessonProgress {
  const allGraduated = unlockedKeys(groups, p, extras).every((k) => isGraduated(stats.get(k), targetWpm, targetAcc, everGraduated.has(k)));
  if (!allGraduated) return p;
  if (p.stage === 'letters') {
    return p.groupIndex < groups.length - 1 ? { groupIndex: p.groupIndex + 1, stage: 'letters' } : { ...p, stage: 'shift' };
  }
  if (p.stage === 'shift' && !isGraduated(stats.get(SHIFT_KEY), targetWpm, targetAcc, everGraduated.has(SHIFT_KEY))) return p;
  // letter combinations without every number and symbol open: finished before they were taught
  const open = p.extraOpen ?? 0;
  if (p.stage === 'ngrams' && open >= extras.length) return p;
  return openExtras(extras, open, p.groupIndex, (k) => everGraduated.has(k));
}
