export type Hand = 'L' | 'R';
export type Finger = 'pinky' | 'ring' | 'middle' | 'index' | 'thumb';
export type RowName = 'number' | 'top' | 'home' | 'bottom' | 'extra' | 'thumb';

export interface KeyPos {
  id: string;
  /** Lotus matrix position; boards set up by hand have none. */
  matrixRow?: number;
  matrixCol?: number;
  hand: Hand;
  row: RowName;
  /** Physical column counted from the outer edge. On the Lotus 6 is the inner [ / ] keys and the top-inner key. */
  col: number;
  finger: Finger;
  /** The inner index column and anything further in: where a key crosses the gap between halves. */
  inner: boolean;
}

const ROWS: RowName[] = ['number', 'top', 'home', 'bottom'];

function fingerForCol(col: number): Finger {
  if (col <= 1) return 'pinky';
  if (col === 2) return 'ring';
  if (col === 3) return 'middle';
  return 'index';
}

export function posInfo(matrixRow: number, matrixCol: number): KeyPos {
  const hand: Hand = matrixRow < 5 ? 'L' : 'R';
  const r = matrixRow % 5;
  const base = { id: `${matrixRow},${matrixCol}`, matrixRow, matrixCol, hand };
  if (r < 4) {
    return { ...base, row: ROWS[r], col: matrixCol, finger: fingerForCol(matrixCol), inner: matrixCol >= 5 };
  }
  if (matrixCol === 0) return { ...base, row: 'number', col: 6, finger: 'index', inner: true };
  if (matrixCol === 5) return { ...base, row: 'home', col: 6, finger: 'index', inner: true };
  return { ...base, row: 'thumb', col: matrixCol, finger: 'thumb', inner: matrixCol >= 5 };
}
