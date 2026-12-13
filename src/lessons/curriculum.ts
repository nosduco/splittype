import { charOfKey, resolveChar, type Board } from '../board/keymap';
import { isGraduated, keyAccuracy, keyWpm, MIN_ATTEMPTS, SHIFT_KEY, type KeyStat } from '../stats/keystats';

export const LESSON_KEYS = "abcdefghijklmnopqrstuvwxyz,.;'/".split('');

export interface LessonProgress {
  groupIndex: number;
  stage: 'letters' | 'shift' | 'ngrams';
}

export const INITIAL_PROGRESS: LessonProgress = { groupIndex: 0, stage: 'letters' };

/** Home row first (both pinkies), then inner home keys, top row, bottom row; mirrored pairs. */
const POSITION_GROUPS: string[][] = [
  ['2,1', '2,2', '2,3', '2,4', '7,4', '7,3', '7,2', '7,1'],
  ['2,5', '7,5'],
  ['1,3', '6,3'],
  ['1,4', '6,4'],
  ['1,2', '6,2'],
  ['1,5', '6,5'],
  ['1,1', '6,1'],
  ['3,3', '8,3'],
  ['3,4', '8,4'],
  ['3,2', '8,2'],
  ['3,5', '8,5'],
  ['3,1', '8,1'],
  ['6,0'],
];

export function unlockGroups(board: Board): string[][] {
  const placed = new Set<string>();
  const groups = POSITION_GROUPS.map((ids) =>
    ids
      .map((id) => board.byId.get(id))
      .map((k) => (k ? charOfKey(k) : null))
      .filter((c): c is string => c !== null && LESSON_KEYS.includes(c) && !placed.has(c) && (placed.add(c), true)),
  ).filter((g) => g.length > 0);
  const rest = LESSON_KEYS.filter((c) => !placed.has(c));
  if (rest.length) groups.push(rest);
  return groups;
}

export function unlockedKeys(groups: string[][], p: LessonProgress): string[] {
  return p.stage === 'letters' ? groups.slice(0, p.groupIndex + 1).flat() : groups.flat();
}

/** Keys that graduated at some point and are now below target. */
export function slippedKeys(
  keys: string[],
  stats: Map<string, KeyStat>,
  targetWpm: number,
  targetAcc: number,
  everGraduated: Set<string>,
): string[] {
  return keys.filter((k) => everGraduated.has(k) && !isGraduated(stats.get(k), targetWpm, targetAcc));
}

export function focusKey(
  keys: string[],
  stats: Map<string, KeyStat>,
  targetWpm: number,
  targetAcc: number,
  board: Board,
  slipped: string[] = [],
): string {
  const pool = slipped.length ? slipped : keys;
  let best = pool[0];
  let bestScore = Infinity;
  for (const key of pool) {
    const st = stats.get(key);
    const attempts = st?.samples.length ?? 0;
    const s =
      attempts < MIN_ATTEMPTS
        ? attempts / MIN_ATTEMPTS - 1
        : Math.min(keyAccuracy(st!) / targetAcc, 1) * Math.min((keyWpm(st!) ?? 0) / targetWpm, 1.5);
    const pinky = resolveChar(board, key)?.key.finger === 'pinky';
    // Favour pinkies in both regimes: scores below zero grow more negative, scores above shrink.
    const score = pinky ? (s < 0 ? s * 1.25 : s * 0.8) : s;
    if (score < bestScore) {
      bestScore = score;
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
): LessonProgress {
  const allGraduated = unlockedKeys(groups, p).every((k) => isGraduated(stats.get(k), targetWpm, targetAcc));
  if (!allGraduated) return p;
  if (p.stage === 'letters') {
    return p.groupIndex < groups.length - 1 ? { groupIndex: p.groupIndex + 1, stage: 'letters' } : { ...p, stage: 'shift' };
  }
  if (p.stage === 'shift' && isGraduated(stats.get(SHIFT_KEY), 0, targetAcc)) return { ...p, stage: 'ngrams' };
  return p;
}
