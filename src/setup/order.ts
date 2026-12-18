import type { RowName } from '../board/geometry';
import type { ProfileKey } from '../board/profile';

const ROW_ORDER: RowName[] = ['number', 'top', 'home', 'bottom', 'extra', 'thumb'];

/** The order setup lights keys in: left half then right, rows top to bottom, outer to inner. */
export function pressOrder<K extends Pick<ProfileKey, 'hand' | 'row' | 'col' | 'id'>>(keys: K[]): K[] {
  const rank = (k: K) => [k.hand === 'L' ? 0 : 1, ROW_ORDER.indexOf(k.row), k.col] as const;
  return [...keys].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || a.id.localeCompare(b.id);
  });
}
